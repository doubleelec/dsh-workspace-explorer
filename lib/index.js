import { createReadStream } from "node:fs";
import { open, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
/** @internal 运行期配置(供单元测试调整),不构成公开 API。 */
const cfg = {
	ignore: [...[
		".git",
		"node_modules",
		"__pycache__",
		".venv",
		"venv",
		".pytest_cache",
		".ruff_cache",
		".mypy_cache",
		"dist",
		"build",
		".next",
		".nuxt",
		"coverage",
		".idea",
		"target"
	]],
	max: 400,
	peekMaxLines: 60
};
/**
* 预览整读上限:whole=true 且 size ≤ WHOLE_MAX_BYTES 时一次返回全文,更大自动回落分页。
* 取值说明:100KB 文档约装 5 万字,已覆盖绝大多数文档;512KB 留约 5 倍余量,
* 本地回环传输毫秒级、渲染无卡顿。「插入内容」复用 whole 分支,但客户端另限
* 32KB(防刷屏聊天框),与此上限互不干扰。老客户端只发 offset/limit,走分页
* 路径,不受影响——协议兼容,无需版本号。
*/
const WHOLE_MAX_BYTES = 524288;
const SMALL_FILE_MAX = 4194304;
const PAGE_SCAN_CHUNK = 262144;
const TREE_MAX_DEPTH = 10;
const TREE_MAX_ENTRIES = 5e3;
const MAX_CACHED_LINES = 2e6;
const LINE_CACHE_MAX_FILES = 64;
/** @internal 大文件行起始字节缓存(key=绝对路径),供单元测试断言,不构成公开 API。 */
const lineIndexCache = /* @__PURE__ */ new Map();
async function readJsonBody(req) {
	let raw = "";
	for await (const chunk of req) raw += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf-8");
	try {
		const parsed = JSON.parse(raw);
		return parsed !== null && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function writeJson(res, value, status = 200) {
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-cache"
	});
	res.end(JSON.stringify(value));
}
/** 媒体类型表(与客户端 format.ts 的 MEDIA_TYPES 对齐):图片/PDF/音/视。 */
const MEDIA_TYPES = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	bmp: "image/bmp",
	ico: "image/x-icon",
	svg: "image/svg+xml",
	avif: "image/avif",
	pdf: "application/pdf",
	mp3: "audio/mpeg",
	wav: "audio/wav",
	ogg: "audio/ogg",
	m4a: "audio/mp4",
	flac: "audio/flac",
	mp4: "video/mp4",
	webm: "video/webm",
	ogv: "video/ogg",
	mov: "video/quicktime"
};
/** 媒体流分块大小:Range/全量都走 createReadStream,大文件不整份进内存。 */
const MEDIA_CHUNK_BYTES = 1048576;
function streamMediaRange(res, abs, range) {
	return new Promise((resolve, reject) => {
		const stream = createReadStream(abs, {
			start: range.start,
			end: range.end,
			highWaterMark: MEDIA_CHUNK_BYTES
		});
		let settled = false;
		const done = (err) => {
			if (settled) return;
			settled = true;
			if (err) reject(err);
			else resolve();
		};
		stream.on("data", (chunk) => {
			try {
				if (!res.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))) {
					stream.pause();
					res.once("drain", () => stream.resume());
				}
			} catch (e) {
				stream.destroy();
				done(e instanceof Error ? e : new Error(String(e)));
			}
		});
		stream.on("error", (err) => done(err));
		stream.on("end", () => {
			try {
				res.end();
			} catch {}
			done();
		});
	});
}
function writeMediaStream(res, abs, contentType, size, range) {
	const start = range === null ? 0 : range.start;
	const end = range === null ? size - 1 : range.end;
	const len = Math.max(0, end - start + 1);
	const headers = {
		"content-type": contentType,
		"content-length": String(len),
		"accept-ranges": "bytes",
		"cache-control": "no-cache",
		"content-disposition": "inline"
	};
	let status = 200;
	if (range !== null) {
		status = 206;
		headers["content-range"] = `bytes ${start}-${end}/${size}`;
	}
	res.writeHead(status, headers);
	if (len === 0) {
		res.end();
		return Promise.resolve();
	}
	return streamMediaRange(res, abs, {
		start,
		end
	});
}
/** 解析 `Range: bytes=start-end`（仅单段）,返回 [start,end] 或 null。
*  边界:不支持多段;start>=size、suffix 为 0、size 为 0 一律 null(上层回 200 整文件)。 */
function parseRange(rangeHeader, size) {
	if (size <= 0) return null;
	if (typeof rangeHeader !== "string" || !rangeHeader.startsWith("bytes=")) return null;
	const spec = rangeHeader.slice(6).trim();
	if (spec.includes(",")) return null;
	const m = /^(\d*)-(\d*)$/.exec(spec);
	if (!m) return null;
	const startStr = m[1] ?? "";
	const endStr = m[2] ?? "";
	let start;
	let end;
	if (startStr === "" && endStr === "") return null;
	if (startStr === "") {
		const n = Number(endStr);
		if (!Number.isFinite(n) || n <= 0) return null;
		start = Math.max(0, size - n);
		end = size - 1;
	} else {
		start = Number(startStr);
		end = endStr === "" ? size - 1 : Number(endStr);
	}
	if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
	if (start < 0 || end < 0 || start >= size || start > end) return null;
	end = Math.min(end, size - 1);
	return {
		start,
		end
	};
}
/** @internal 把「工作区根目录 + 相对路径」解析为绝对路径,并校验 rel 不含危险段。 */
function resolveRel(root, rel) {
	if (root === "") return { error: "missing-root" };
	if (rel !== "") {
		if (rel.includes("\\")) return { error: "bad-rel" };
		if (rel.split("/").some((s) => s === "" || s === "." || s === "..")) return { error: "bad-rel" };
	}
	return { abs: rel === "" ? root : root.replace(/\/+$/, "") + "/" + rel };
}
/** @internal 列一个目录层级(目录优先、按名排序、噪声目录过滤、400 上限)。 */
async function listDir(abs, baseRel) {
	const dirents = await readdir(abs, { withFileTypes: true });
	const out = [];
	for (const d of dirents) {
		if (d.name === ".DS_Store") continue;
		if (d.isDirectory() && cfg.ignore.includes(d.name)) continue;
		const target = join(abs, d.name);
		let size = null;
		if (d.isFile()) try {
			size = (await stat(target)).size;
		} catch {}
		out.push({
			name: d.name,
			type: d.isDirectory() ? "directory" : "file",
			path: target,
			rel: baseRel === "" ? d.name : baseRel + "/" + d.name,
			size
		});
	}
	out.sort((a, b) => a.type !== b.type ? a.type === "directory" ? -1 : 1 : a.name.localeCompare(b.name));
	const truncated = out.length > cfg.max;
	return {
		entries: truncated ? out.slice(0, cfg.max) : out,
		truncated
	};
}
/**
* 按行读取 [offset, offset+limit) 一页内容。
* 小文件(≤4MB)整读、行数精确;大文件块扫描定位行区间,行数未知(null)。
* 注意:预览/编辑整读走 `whole` 分支(上限 WHOLE_MAX_BYTES),此处 SMALL_FILE_MAX
* 只决定分页查询走"整读内存分支"还是"块扫描分支",与 whole 上限是两个独立阈值。
*/
/** @internal 按行读取一页内容。 */
async function readLinesPage(abs, offset, limit) {
	const size = (await stat(abs)).size;
	if (size <= SMALL_FILE_MAX) {
		const lines = (await readFile(abs)).toString("utf-8").split("\n");
		if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
		const page = lines.slice(offset, offset + limit);
		return {
			content: page.join("\n"),
			startLine: offset,
			lineCount: lines.length,
			hasMore: offset + page.length < lines.length
		};
	}
	return pageScanLarge(abs, size, offset, limit);
}
/** @internal 大文件分页:增量缓存每行起始字节,翻页复用已扫描结果,避免每页从头重扫 O(n)。 */
async function pageScanLarge(abs, size, offset, limit) {
	const target = offset + limit;
	const fh = await open(abs, "r");
	try {
		if (target > MAX_CACHED_LINES) {
			let pos = 0;
			let newlines = 0;
			let startByte = offset === 0 ? 0 : -1;
			let endByte = -1;
			while (pos < size && endByte === -1) {
				const want = Math.min(PAGE_SCAN_CHUNK, size - pos);
				const chunk = Buffer.allocUnsafe(want);
				await fh.read(chunk, 0, want, pos);
				let idx = chunk.indexOf(10);
				while (idx !== -1) {
					newlines++;
					if (newlines === offset) startByte = pos + idx + 1;
					if (newlines === target) {
						endByte = pos + idx + 1;
						break;
					}
					idx = chunk.indexOf(10, idx + 1);
				}
				pos += want;
			}
			if (startByte === -1) startByte = size;
			if (endByte === -1) endByte = size;
			const len = endByte - startByte;
			const buf = len > 0 ? Buffer.allocUnsafe(len) : Buffer.alloc(0);
			if (len > 0) await fh.read(buf, 0, len, startByte);
			return {
				content: buf.toString("utf-8").replace(/\n$/, ""),
				startLine: offset,
				lineCount: null,
				hasMore: endByte < size
			};
		}
		let cached = lineIndexCache.get(abs);
		if (!cached || cached.size !== size) {
			if (lineIndexCache.size >= LINE_CACHE_MAX_FILES) lineIndexCache.clear();
			cached = {
				offsets: [0],
				scannedBytes: 0,
				size
			};
			lineIndexCache.set(abs, cached);
		}
		while (cached.offsets.length <= target && cached.scannedBytes < size) {
			const pos = cached.scannedBytes;
			const want = Math.min(PAGE_SCAN_CHUNK, size - pos);
			const chunk = Buffer.allocUnsafe(want);
			await fh.read(chunk, 0, want, pos);
			let idx = chunk.indexOf(10);
			while (idx !== -1) {
				cached.offsets.push(pos + idx + 1);
				idx = chunk.indexOf(10, idx + 1);
			}
			cached.scannedBytes = pos + want;
		}
		const startByte = offset < cached.offsets.length ? cached.offsets[offset] : size;
		const endByte = target < cached.offsets.length ? cached.offsets[target] : size;
		const len = endByte - startByte;
		const buf = len > 0 ? Buffer.allocUnsafe(len) : Buffer.alloc(0);
		if (len > 0) await fh.read(buf, 0, len, startByte);
		const fullyScanned = cached.scannedBytes >= size;
		const lastOffset = cached.offsets[cached.offsets.length - 1];
		const lineCount = fullyScanned ? cached.offsets.length - (lastOffset === size ? 1 : 0) : null;
		return {
			content: buf.toString("utf-8").replace(/\n$/, ""),
			startLine: offset,
			lineCount,
			hasMore: endByte < size
		};
	} finally {
		await fh.close();
	}
}
/** @internal 嗅探是否二进制(NUL 字节),只读前 8KB。 */
async function sniffBinary(abs, size) {
	const probe = Buffer.alloc(Math.min(8192, size));
	if (probe.length === 0) return false;
	const fh = await open(abs, "r");
	try {
		await fh.read(probe, 0, probe.length, 0);
	} finally {
		await fh.close();
	}
	return probe.includes(0);
}
/**
* @internal 读工作区当前 Git 分支:自 root 向上找 .git(目录本身或文件 gitdir 指针),
* 读 HEAD 的 ref;detached 返回短 SHA。无仓库返回 branch:null。
* 纯文件读,不起 git 子进程(沙箱内 git/ssh 起不来,且分支名不值得子进程开销)。
* 找到 .git 即停:HEAD 读取失败回 branch:null,不再上溯父目录(防误报上级仓库分支)。
*/
async function readGitBranch(root) {
	if (root === "") return { branch: null };
	let dir = root.replace(/\/+$/, "");
	for (let depth = 0; depth < 12 && dir !== ""; depth++) {
		const dot = join(dir, ".git");
		let st;
		try {
			st = await stat(dot);
		} catch {
			st = null;
		}
		if (st !== null) try {
			let gitDir = dot;
			if (!st.isDirectory()) {
				const ptr = (await readFile(dot, "utf-8")).trim();
				const m = /^gitdir:\s*(.+)$/.exec(ptr);
				if (!m) return { branch: null };
				gitDir = m[1].startsWith("/") || /^[A-Za-z]:[/\\]/.test(m[1]) ? m[1] : join(dir, m[1]);
			}
			const head = (await readFile(join(gitDir, "HEAD"), "utf-8")).trim();
			const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
			if (ref) return { branch: ref[1] };
			if (/^[0-9a-f]{7,40}$/i.test(head)) return {
				branch: null,
				detachedSha: head.slice(0, 7)
			};
			return { branch: null };
		} catch {
			return { branch: null };
		}
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return { branch: null };
}
/** @internal 递归收集目录树节点(树根相对 rel 从 '' 开始;受深度/条目预算限制)。 */
async function buildTreeNodes(abs, rel, depth, budget, out) {
	if (depth < 0 || budget.remaining <= 0) return;
	const { entries } = await listDir(abs, rel);
	for (const e of entries) {
		if (budget.remaining <= 0) break;
		out.push({
			name: e.name,
			type: e.type,
			rel: e.rel
		});
		budget.remaining--;
		if (e.type === "directory") await buildTreeNodes(e.path, e.rel, depth - 1, budget, out);
	}
}
var src_default = {
	inject: ["webServer"],
	apply(ctx) {
		const routes = [
			{
				kind: "exact",
				path: "/dsh-we/api/config",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					if (Array.isArray(body.ignore)) cfg.ignore = body.ignore.map((s) => String(s)).filter((s) => s !== "");
					if (typeof body.max === "number" && body.max >= 1 && body.max <= 2e3) cfg.max = Math.floor(body.max);
					if (typeof body.peekMaxLines === "number" && body.peekMaxLines >= 10 && body.peekMaxLines <= 500) cfg.peekMaxLines = Math.floor(body.peekMaxLines);
					return writeJson(res, {
						ok: true,
						ignore: cfg.ignore,
						max: cfg.max,
						peekMaxLines: cfg.peekMaxLines
					});
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/list",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					const rel = String(body.rel ?? "");
					const resolved = resolveRel(String(body.root ?? body.path ?? ""), rel);
					if ("error" in resolved) return writeJson(res, {
						ok: false,
						error: resolved.error
					});
					const abs = resolved.abs;
					try {
						const { entries, truncated } = await listDir(abs, rel);
						return writeJson(res, {
							ok: true,
							path: abs,
							rel,
							entries,
							truncated
						});
					} catch (err) {
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						});
					}
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/peek",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					const resolved = resolveRel(String(body.root ?? ""), String(body.rel ?? ""));
					if ("error" in resolved) return writeJson(res, {
						ok: false,
						error: resolved.error
					});
					const path = resolved.abs;
					try {
						const size = (await stat(path)).size;
						if (await sniffBinary(path, size)) return writeJson(res, {
							ok: true,
							binary: true,
							size,
							lineCount: null,
							startLine: 0,
							content: "",
							hasMore: false
						});
						if (body.whole === true && size <= WHOLE_MAX_BYTES) {
							const lines = (await readFile(path)).toString("utf-8").split("\n");
							if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
							return writeJson(res, {
								ok: true,
								binary: false,
								size,
								lineCount: lines.length,
								startLine: 0,
								content: lines.join("\n"),
								hasMore: false
							});
						}
						return writeJson(res, {
							ok: true,
							binary: false,
							size,
							...await readLinesPage(path, Math.max(0, Math.floor(Number(body.offset) || 0)), Math.min(2e3, Math.max(1, Math.floor(Number(body.limit) || cfg.peekMaxLines))))
						});
					} catch (err) {
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						});
					}
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/tree",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					const resolved = resolveRel(String(body.root ?? ""), String(body.rel ?? ""));
					if ("error" in resolved) return writeJson(res, {
						ok: false,
						error: resolved.error
					});
					const path = resolved.abs;
					const depth = Math.min(TREE_MAX_DEPTH, Math.max(1, Math.floor(Number(body.depth) || 3)));
					const maxEntries = Math.min(TREE_MAX_ENTRIES, Math.max(1, Math.floor(Number(body.maxEntries) || 200)));
					try {
						const name = basename(path.replace(/\/+$/, "")) || basename(path);
						const entries = [];
						const budget = { remaining: maxEntries };
						await buildTreeNodes(path, "", depth, budget, entries);
						return writeJson(res, {
							ok: true,
							name,
							entries,
							entryCount: entries.length,
							truncated: budget.remaining <= 0
						});
					} catch (err) {
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						});
					}
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/media",
				handler: async (req, res) => {
					const q = new URL(req.url ?? "", "http://localhost").searchParams;
					const root = q.get("root") ?? "";
					const rel = q.get("rel") ?? "";
					const resolved = resolveRel(root, rel);
					if ("error" in resolved) return writeJson(res, {
						ok: false,
						error: resolved.error
					}, 403);
					const dot = rel.lastIndexOf(".");
					const contentType = dot >= 0 ? MEDIA_TYPES[rel.slice(dot + 1).toLowerCase()] : void 0;
					if (contentType === void 0) return writeJson(res, {
						ok: false,
						error: "not-media"
					}, 415);
					try {
						const info = await stat(resolved.abs);
						if (!info.isFile()) return writeJson(res, {
							ok: false,
							error: "not-file"
						}, 404);
						const size = info.size;
						const rawRange = req.headers["range"] ?? req.headers["Range"];
						const range = parseRange(typeof rawRange === "string" ? rawRange : void 0, size);
						return await writeMediaStream(res, resolved.abs, contentType, size, range);
					} catch (err) {
						if (res.headersSent) return;
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						}, 404);
					}
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/write",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					const resolved = resolveRel(String(body.root ?? ""), String(body.rel ?? ""));
					if ("error" in resolved) return writeJson(res, {
						ok: false,
						error: resolved.error
					});
					const abs = resolved.abs;
					const content = typeof body.content === "string" ? body.content : null;
					if (content === null) return writeJson(res, {
						ok: false,
						error: "missing-content"
					});
					try {
						if (typeof body.expectedSize === "number") try {
							const info = await stat(abs);
							if (info.size !== body.expectedSize) return writeJson(res, {
								ok: false,
								error: "file-changed",
								currentSize: info.size
							});
						} catch {}
						await writeFile(abs, content, "utf-8");
						return writeJson(res, {
							ok: true,
							size: (await stat(abs)).size
						});
					} catch (err) {
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						});
					}
				}
			},
			{
				kind: "exact",
				path: "/dsh-we/api/branch",
				handler: async (req, res) => {
					const body = await readJsonBody(req);
					const root = String(body.root ?? "");
					try {
						const info = await readGitBranch(root);
						return writeJson(res, {
							ok: true,
							branch: info.branch,
							detachedSha: info.detachedSha ?? null
						});
					} catch (err) {
						return writeJson(res, {
							ok: false,
							error: err instanceof Error ? err.message : String(err)
						});
					}
				}
			}
		];
		ctx.effect(() => {
			const disposers = [];
			try {
				for (const route of routes) disposers.push(ctx.webServer.register(route));
			} catch (error) {
				for (const dispose of disposers) dispose();
				throw error;
			}
			return () => {
				for (const dispose of disposers) dispose();
			};
		});
	}
};
//#endregion
export { MEDIA_TYPES, buildTreeNodes, cfg, src_default as default, lineIndexCache, listDir, pageScanLarge, parseRange, readGitBranch, readLinesPage, resolveRel, sniffBinary };
