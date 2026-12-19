window.__ModuleLoader__.load({
	id: "@doubleelec/dsh-file-pop",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		let react_dom = require("react-dom");
		// src/client/format.ts
		/**
		* 纯格式化工具(浏览器端,无 DOM / 无副作用),供面板与单元测试复用。
		*/
		/** 人类可读文件大小(空值返回空串)。 */
		const fmtSize = (n) => {
			if (n == null) return "";
			if (n < 1024) return `${n} B`;
			if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
			return `${(n / 1048576).toFixed(1)} MB`;
		};
		/** 浏览器安全的 basename(兼容正斜杠结尾;DSH 内不依赖 node:path)。 */
		const basename = (p) => {
			const s = p.replace(/\/+$/, "");
			const i = s.lastIndexOf("/");
			return i >= 0 ? s.slice(i + 1) : s;
		};
		/** 根目录相等比较(归一化后):反斜杠转正斜杠、去尾斜杠;不做大小写折叠以免误判 Linux 目录。 */
		const normRoot = (p) => p.replace(/\\/g, "/").replace(/\/+$/, "");
		function sameRootPath(a, b) {
			return normRoot(a) === normRoot(b);
		}
		/**
		* 显示用路径:统一分隔符为当前系统原生形式(Windows 用反斜杠,其余用正斜杠)。
		* 内部拼接/比较一律用正斜杠归一形态,仅展示与 @ 引用文本走这里,避免
		* 同一路径 D:\...\a/b.md 混用两种分隔符。
		*/
		function displayPath(p) {
			const sep = typeof navigator !== "undefined" && /win/i.test(navigator.platform || navigator.userAgent || "") ? "\\" : "/";
			return p.replace(/\\/g, "/").split("/").join(sep);
		}
		/** 取小写扩展名;点开头(隐藏文件)或无扩展名返回空串。 */
		const extOf = (name) => {
			const i = name.lastIndexOf(".");
			return i <= 0 ? "" : name.slice(i + 1).toLowerCase();
		};
		/** 展示层噪声目录名单(与 host 名单一致,前端展示过滤用,host 不动)。 */
		const NOISE_DIRS = [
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
		];
		/** 展示层噪声判断(纯前端,host 不动):名单命中的目录必藏;hideNoise 开时外加所有 `.` 开头目录。点开头文件永远保留。 */
		function isNoiseDir(name, hideNoise) {
			return NOISE_DIRS.includes(name) || hideNoise && name.startsWith(".");
		}
		/** 展示层过滤:文件树渲染前调用;host 返回全量,@ 搜索走原数据不受影响。 */
		function visibleEntries(entries, hideNoise) {
			if (!hideNoise) return entries.filter((e) => !(e.type === "directory" && NOISE_DIRS.includes(e.name)));
			return entries.filter((e) => e.type !== "directory" || !isNoiseDir(e.name, true));
		}
		const FILE_ADDRESS_PREFIX = "dsh-resource://file/";
		/** 解析 session 域文件地址;absolute 域/非法地址返回 undefined(与宿主 parseFileAddress 同款语义)。 */
		function parseSessionFileAddress(address) {
			if (!address.startsWith(FILE_ADDRESS_PREFIX)) return void 0;
			const end = address.search(/[?#]/);
			const segs = (end === -1 ? address.slice(20) : address.slice(20, end)).split("/");
			if (segs[0] !== "session") return void 0;
			const rawId = segs[1];
			const rawPath = segs.slice(2);
			if (!rawId || rawPath.length === 0) return void 0;
			try {
				return {
					sessionId: decodeURIComponent(rawId),
					path: rawPath.map((s) => decodeURIComponent(s)).join("/")
				};
			} catch {
				return;
			}
		}
		/**
		* 解析 absolute 域文件地址(dsh-resource://file/absolute/<绝对路径>):无 session,
		* 路径直接还原为绝对文件系统路径。工作区外的文件经此转交弹窗预览,不再落回内置侧栏。
		*/
		function parseAbsoluteFileAddress(address) {
			if (!address.startsWith(FILE_ADDRESS_PREFIX)) return void 0;
			const end = address.search(/[?#]/);
			const segs = (end === -1 ? address.slice(20) : address.slice(20, end)).split("/");
			if (segs[0] !== "absolute") return void 0;
			const rawPath = segs.slice(1);
			if (rawPath.length === 0 || rawPath.every((s) => s === "")) return void 0;
			try {
				return { path: rawPath.map((s) => decodeURIComponent(s)).join("/") };
			} catch {
				return;
			}
		}
		/** 地址末段文件名(tab 标题用,逐段解码)。 */
		function basenameOfAddress(address) {
			const clean = address.split(/[?#]/)[0] ?? address;
			const last = clean.slice(clean.lastIndexOf("/") + 1);
			if (last === "") return address;
			try {
				return decodeURIComponent(last);
			} catch {
				return last;
			}
		}
		/** 绝对文件系统路径?盘符形(C:/)、根形(/…)、UNC(//server)均算,反斜杠先归一。 */
		function isAbsoluteFsPath(p) {
			const n = p.replace(/\\/g, "/");
			return n.startsWith("/") || /^[A-Za-z]:(\/|$)/.test(n);
		}
		/**
		* 把可能是相对/混杂形态的路径归一化为绝对路径:
		* - 反斜杠转正斜杠,先剥前导斜杠盘符形态 /C:/…(地址段还原常见,否则会拼出
		*   C:/C:/… 双盘符,Host 侧 stat 报 ENOENT);
		* - 绝对路径(盘符/根/UNC)原样归一(去尾斜杠、合并 .. 与 .);
		* - 相对路径先与 cwd 一起归一(处理 ../),再拆;
		* - 无 cwd 时相对路径原样返回(交给调用方拒)。
		*/
		function normalizeAbsPath(p, cwd) {
			let n = p.replace(/\\/g, "/");
			if (/^\/[A-Za-z]:(\/|$)/.test(n)) n = n.slice(1);
			if (!isAbsoluteFsPath(n)) {
				if (!cwd) return n.replace(/\/+$/, "");
				const base = cwd.replace(/\\/g, "/");
				n = `${(/^\/[A-Za-z]:(\/|$)/.test(base) ? base.slice(1) : base).replace(/\/+$/, "")}/${n}`;
			}
			const unc = n.startsWith("//");
			const drive = /^[A-Za-z]:/.test(n) ? n.slice(0, 2) : "";
			const rest = drive ? n.slice(2) : n;
			const segs = [];
			for (const seg of rest.split("/")) {
				if (seg === "" || seg === ".") continue;
				if (seg === "..") {
					segs.pop();
					continue;
				}
				segs.push(seg);
			}
			const joined = segs.join("/");
			if (drive) return joined ? `${drive}/${joined}` : `${drive}/`;
			if (unc) return `//${joined}`;
			return `/${joined}`;
		}
		/**
		* 把归一化后的绝对路径拆成 { dir, base }:dir 为父目录(Host 根目录约束用),
		* base 为文件名。盘符根目录文件的 dir 退化为盘符根(C:/)。
		*/
		function splitAbsDirBase(abs) {
			const n = normalizeAbsPath(abs);
			const i = n.lastIndexOf("/");
			if (i < 0) return {
				dir: n,
				base: ""
			};
			let dir = n.slice(0, i) || "/";
			if (/^[A-Za-z]:$/.test(dir)) dir = `${dir}/`;
			const base = n.slice(i + 1);
			return {
				dir,
				base
			};
		}
		/**
		* 由条目绝对路径与相对 rel 反推其根目录(预览自身根):abs 必须以 rel 结尾,
		* 切掉尾部 rel 段即根;对不齐(手造 entry)返回 null 由调用方退到当前树根。
		* 直接用 entry 自身数据推导,避免用「已保存预览」的根——会话桶忽略 root 时
		* 会串到上一个文件的根,导致工作区外文件按工作区根去读(ENOENT)。
		*/
		function rootFromEntryPath(absPath, rel, fallback) {
			const a = absPath.replace(/\\/g, "/").replace(/\/+$/, "");
			const r = rel.replace(/\\/g, "/").replace(/^\/+/, "");
			if (r === "") return fallback;
			const suffix = `/${r}`;
			if (a.toLowerCase().endsWith(suffix.toLowerCase())) {
				const root = a.slice(0, a.length - suffix.length);
				return root === "" ? "/" : root;
			}
			return fallback;
		}
		/**
		* abs 在 root 之下时返回相对部分(相等返回 ''),不在其下返回 undefined。
		* 比较大小写不敏感(Windows 盘符/路径大小写惯例),切片用原始归一串保大小写。
		*/
		function relFromAbs(root, abs) {
			const nr = root.replace(/\\/g, "/").replace(/\/+$/, "");
			const na = abs.replace(/\\/g, "/").replace(/\/+$/, "");
			if (nr === "") return void 0;
			if (na.toLowerCase() === nr.toLowerCase()) return "";
			const prefix = nr.toLowerCase() + "/";
			if (!na.toLowerCase().startsWith(prefix)) return void 0;
			return na.slice(nr.length + 1);
		}
		/** 可在预览页用浏览器原生元素渲染的媒体类型(按扩展名);图/PDF/音/视,
		*  其余二进制仍只提示引用(系统/宿主能力之外不堆代码)。 */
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
		/** 文件名 → 媒体 MIME(小写扩展名匹配),非媒体返回 undefined。 */
		function mediaTypeOf(name) {
			const dot = name.lastIndexOf(".");
			if (dot < 0) return void 0;
			return MEDIA_TYPES[name.slice(dot + 1).toLowerCase()];
		}
		/** 媒体文件路由(绝对路径,与文本接口 api() 的 /dsh-we/api/* 同形);页面 <base href="./"> 下相对路径会落到站点根而非插件路由。 */
		function mediaFileUrl(root, rel) {
			return `/dsh-we/api/media?${new URLSearchParams({
				root,
				rel
			}).toString()}`;
		}
		/**
		* Markdown 内嵌图片 src → 可直接放进 <img> 的地址(纯函数,供渲染层与单测共用)。
		* - http(s)://、//、data:(大小写不敏感)外链原样返回;
		* - 相对路径以 md 工作区相对路径(mdRel)所在目录为基:归一化 `.`/`..` 段,
		*   越出工作区根返回 null,decode 后须命中 mediaTypeOf;
		* - 空串、根路径/反斜杠开头、任何 scheme(file:、C: 等)一律 null——
		*   调用方据此回退纯文本 alt,不会拼出可外跳地址。
		* 返回值是已归一的 rel 或原样外链;工作区外链由 mediaFileUrl(root, rel) 拼装。
		*/
		function resolveEmbeddedMediaRel(src, mdRel) {
			const s = src.trim().replace(/^<|>$/g, "");
			if (s === "") return null;
			if (/^https?:\/\//i.test(s) || s.startsWith("//") || /^data:/i.test(s)) return s;
			if (s.startsWith("/") || s.startsWith("\\") || /^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
			const dir = mdRel.includes("/") ? mdRel.slice(0, mdRel.lastIndexOf("/")) : "";
			const joined = dir === "" ? s : `${dir}/${s}`;
			const parts = [];
			for (const seg of joined.split("/")) {
				if (seg === "" || seg === ".") continue;
				if (seg === "..") {
					if (parts.length === 0) return null;
					parts.pop();
					continue;
				}
				parts.push(seg);
			}
			const rel = parts.join("/");
			if (rel === "") return null;
			let decoded;
			try {
				decoded = decodeURIComponent(rel);
			} catch {
				return null;
			}
			if (mediaTypeOf(decoded) === void 0) return null;
			return decoded;
		}
		/** resolveEmbeddedMediaRel 的结果是否外链(http(s)://、//、data:),原样可放进 <img src>;否则为工作区相对路径,须经 mediaFileUrl 拼装。 */
		function isExternalEmbeddedSrc(resolved) {
			return /^https?:\/\//i.test(resolved) || resolved.startsWith("//") || /^data:/i.test(resolved);
		}
		/** 1-based 行号 → 0-based 页号(与 peek 分页 pageSize 对齐)。 */
		function pageForLine(line, pageSize) {
			if (!Number.isFinite(line) || line <= 1) return 0;
			const size = pageSize > 0 ? Math.floor(pageSize) : 200;
			return Math.floor((Math.floor(line) - 1) / size);
		}
		const CHANGES_REVIEW_PREFIX = "dsh-resource://changes-review/session/";
		/** 解析 changes-review 地址(与宿主 parseChangesReviewAddress 同款语义)。 */
		function parseChangesReviewAddress(address) {
			if (!address.startsWith(CHANGES_REVIEW_PREFIX)) return void 0;
			const parts = address.slice(38).split("/");
			if (parts.length !== 3) return void 0;
			const [rawId, seqText, turnText] = parts;
			if (rawId === "" || !/^\d+$/.test(seqText) || !/^[1-9]\d*$/.test(turnText)) return void 0;
			try {
				return {
					sessionId: decodeURIComponent(rawId),
					seq: Number(seqText),
					turn: Number(turnText)
				};
			} catch {
				return;
			}
		}
		/** 摘要路由(document-relative,与宿主 changesSummaryUrl 同形)。 */
		function changesSummaryUrl(sessionId, seq) {
			return `api/changes.summary?${new URLSearchParams({
				sessionId,
				seq: String(seq)
			}).toString()}`;
		}
		/** 单文件对比路由(与宿主 changesDiffUrl 同形)。 */
		function changesDiffUrl(sessionId, seq, index) {
			return `api/changes.diff?${new URLSearchParams({
				sessionId,
				seq: String(seq),
				index: String(index)
			}).toString()}`;
		}
		/** 逐段编码(保留盘符冒号),与宿主 sessionFileAddress 同款。 */
		function encodeAddressPath(path) {
			return path.split("/").map((seg) => encodeURIComponent(seg).replace(/%3A/gi, ":")).join("/");
		}
		/**
		* 本地版 fileAddressFor(review 正文「打开文件本身」用):
		* 工作区内相对/绝对路径 → 相对段,工作区外绝对路径保持绝对拼法,仍在 session 域内。
		*/
		function sessionFileAddressLocal(sessionId, cwd, path) {
			const normalized = path.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
			const rel = isAbsoluteFsPath(normalized) && cwd ? relFromAbs(cwd, normalized) : void 0;
			const inner = isAbsoluteFsPath(normalized) ? rel !== void 0 && rel !== "" ? rel : normalized : normalized;
			return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${encodeAddressPath(inner)}`;
		}
		/** 已改文件路径 → 工作区相对路径(转交弹窗预览页用);工作区外/越界返回 undefined。 */
		function changedFileRelLocal(cwd, path) {
			const normalized = path.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
			if (normalized === "" || normalized === ".." || normalized.startsWith("../")) return void 0;
			if (isAbsoluteFsPath(normalized)) {
				if (!cwd) return void 0;
				const rel = relFromAbs(cwd, normalized);
				return rel !== void 0 && rel !== "" ? rel : void 0;
			}
			return normalized;
		}
		function isRecordLike(value) {
			return typeof value === "object" && value !== null && !Array.isArray(value);
		}
		function isChangesSummaryLike(value) {
			if (!isRecordLike(value)) return false;
			const { turn, files, total, added, deleted } = value;
			return Number.isSafeInteger(turn) && turn >= 1 && Number.isSafeInteger(total) && Number.isSafeInteger(added) && Number.isSafeInteger(deleted) && Array.isArray(files) && files.every((f) => isRecordLike(f) && typeof f.path === "string" && f.path.length > 0 && typeof f.display === "string" && f.display.length > 0 && Number.isSafeInteger(f.added) && Number.isSafeInteger(f.deleted) && (f.binary === void 0 || f.binary === true) && (f.oversized === void 0 || f.oversized === true));
		}
		function isChangesDiffLike(value) {
			if (!isRecordLike(value)) return false;
			const { kind, path, display } = value;
			if (typeof path !== "string" || path.length === 0 || typeof display !== "string" || display.length === 0) return false;
			if (kind === "binary" || kind === "oversized") return true;
			if (kind !== "text") return false;
			const { before, after, hunks, coarse } = value;
			return typeof before === "boolean" && typeof after === "boolean" && typeof coarse === "boolean" && Array.isArray(hunks) && hunks.every((h) => isRecordLike(h) && [
				h.oldStart,
				h.oldLines,
				h.newStart,
				h.newLines
			].every((n) => Number.isSafeInteger(n) && n >= 0) && Array.isArray(h.lines) && h.lines.every((line) => typeof line === "string" && /^[+ -]/.test(line)));
		}
		function diffRows(hunk) {
			let oldNo = hunk.oldStart;
			let newNo = hunk.newStart;
			return hunk.lines.map((line) => {
				const text = line.slice(1);
				switch (line[0]) {
					case "+": return {
						kind: "add",
						newNo: newNo++,
						text
					};
					case "-": return {
						kind: "del",
						oldNo: oldNo++,
						text
					};
					default: return {
						kind: "context",
						oldNo: oldNo++,
						newNo: newNo++,
						text
					};
				}
			});
		}
		function splitDiffRows(hunk) {
			const rows = [];
			let dels = [];
			let adds = [];
			const flush = () => {
				for (let at = 0; at < Math.max(dels.length, adds.length); at += 1) {
					const left = dels[at];
					const right = adds[at];
					rows.push({
						...left === void 0 ? {} : { left },
						...right === void 0 ? {} : { right }
					});
				}
				dels = [];
				adds = [];
			};
			for (const row of diffRows(hunk)) if (row.kind === "del") dels.push({
				no: row.oldNo,
				text: row.text,
				kind: "del"
			});
			else if (row.kind === "add") adds.push({
				no: row.newNo,
				text: row.text,
				kind: "add"
			});
			else {
				flush();
				rows.push({
					left: {
						no: row.oldNo,
						text: row.text,
						kind: "context"
					},
					right: {
						no: row.newNo,
						text: row.text,
						kind: "context"
					}
				});
			}
			flush();
			return rows;
		}
		// src/client/store.ts
		/**
		* Client-side observable store for dsh-file-pop.
		*
		* Consolidates the 7 module-level mutable singletons (cfg, sessionCwds, open,
		* bridge, activeWorkspaceRoot, sessionsCwdRoot, activeCwd, activeSessionId,
		* fileCache) into a single store with getSnapshot/subscribe/useSyncExternalStore
		* semantics. Eliminates dual source of truth and HMR state leakage.
		*
		* index.tsx delegates all reads/writes here; no parallel module-level
		* mutable state remains.
		*/
		const CFG_DEFAULTS = {
			hideNoise: true,
			showSize: true,
			refStyle: "relative",
			width: 384,
			takeover: true,
			autoRefresh: true
		};
		function createDefaultStore() {
			return {
				cfg: { ...CFG_DEFAULTS },
				sessionCwds: /* @__PURE__ */ new Map(),
				open: false,
				bridge: null,
				activeWorkspaceRoot: null,
				sessionsCwdRoot: null,
				activeCwd: null,
				activeSessionId: null,
				fileCache: {
					root: null,
					files: [],
					promise: null
				},
				clipboard: null
			};
		}
		let store = createDefaultStore();
		const listeners = /* @__PURE__ */ new Set();
		function notify() {
			listeners.forEach((fn) => fn());
		}
		function subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		function useStore(selector) {
			return (0, react.useSyncExternalStore)(subscribe, () => selector(store), () => selector(store));
		}
		function getCfg$1() {
			return store.cfg;
		}
		function setCfg$1(patch) {
			store = {
				...store,
				cfg: {
					...store.cfg,
					...patch
				}
			};
			notify();
		}
		function resetCfg$1() {
			store = {
				...store,
				cfg: { ...CFG_DEFAULTS }
			};
			notify();
		}
		function getOpen() {
			return store.open;
		}
		function setOpen$1(v) {
			store = {
				...store,
				open: v
			};
			notify();
		}
		function getBridge$1() {
			return store.bridge;
		}
		function setBridge$1(b) {
			store = {
				...store,
				bridge: b
			};
			notify();
		}
		function getActiveCwd() {
			return store.activeCwd;
		}
		function setActiveCwd$1(c) {
			if (c === store.activeCwd) return;
			store = {
				...store,
				activeCwd: c
			};
			notify();
		}
		function getActiveSessionId$1() {
			return store.activeSessionId;
		}
		function setActiveSessionId$1(id) {
			if (id === store.activeSessionId) return;
			store = {
				...store,
				activeSessionId: id
			};
			notify();
		}
		function getActiveWorkspaceRoot() {
			return store.activeWorkspaceRoot;
		}
		function setActiveWorkspaceRoot(r) {
			if (r !== store.activeWorkspaceRoot) {
				store = {
					...store,
					activeWorkspaceRoot: r
				};
				notify();
			}
		}
		function getSessionsCwdRoot() {
			return store.sessionsCwdRoot;
		}
		function setSessionsCwdRoot(r) {
			store = {
				...store,
				sessionsCwdRoot: r
			};
			notify();
		}
		function getSessionCwd$1(sessionId) {
			return store.sessionCwds.get(sessionId) ?? null;
		}
		function setSessionCwd$1(sessionId, cwd) {
			if (cwd) {
				if (store.sessionCwds.get(sessionId) === cwd) return false;
				const next = new Map(store.sessionCwds);
				next.set(sessionId, cwd);
				store = {
					...store,
					sessionCwds: next
				};
				notify();
				return true;
			}
			if (store.sessionCwds.has(sessionId)) {
				const next = new Map(store.sessionCwds);
				next.delete(sessionId);
				store = {
					...store,
					sessionCwds: next
				};
				notify();
				return true;
			}
			return false;
		}
		function getFileCache() {
			return store.fileCache;
		}
		function setFileCache(patch) {
			store = {
				...store,
				fileCache: {
					...store.fileCache,
					...patch
				}
			};
			notify();
		}
		function resetExplorerStore() {
			store = createDefaultStore();
			notify();
		}
		function getClipboard() {
			return store.clipboard;
		}
		function setClipboard(clipboard) {
			store = {
				...store,
				clipboard
			};
			notify();
		}
		function clearClipboard() {
			if (store.clipboard === null) return;
			store = {
				...store,
				clipboard: null
			};
			notify();
		}
		function subscribeCfg$1(fn) {
			return subscribe(() => fn(getCfg$1()));
		}
		function notifySessionCwds$1() {
			notify();
		}
		function emitRoot$1() {
			notify();
		}
		function useCwdVersion$1() {
			return useStore((s) => s.sessionCwds.size);
		}
		function useTakeoverCfg$1() {
			const cfg = useCfg();
			return {
				takeover: cfg.takeover,
				autoRefresh: cfg.autoRefresh
			};
		}
		function useCfg() {
			return useStore((s) => s.cfg);
		}
		function useOpen() {
			return useStore((s) => s.open);
		}
		function useActiveCwd$1() {
			return useStore((s) => s.activeCwd);
		}
		function useActiveSessionId$1() {
			return useStore((s) => s.activeSessionId);
		}
		function useClipboard() {
			return useStore((s) => s.clipboard);
		}
		function useEffectiveRoot$1() {
			return useStore((s) => s.activeWorkspaceRoot ?? s.sessionsCwdRoot);
		}
		// package.json
		var version = "0.15.5";
		// src/client/i18n.ts
		/**
		* 国际化词典与翻译函数(跟随 DSH 界面语言)。
		* apply() 通过 locale 服务绑定后调用 rebindLocale() 替换默认 zh 回退。
		*/
		const NS = "dsh-file-pop";
		const DICTS = {
			zh: {
				"panel.title": "工作区文件",
				"ws.current": "当前目录",
				"search.ph": "搜索文件(仅已加载目录)…",
				hint: "右键/长按:复制/剪切/粘贴/改名/删除 | 点击文件:预览 | ↙ 或拖拽:插入对话 | Shift/Ctrl + 点击:多选",
				"empty.title": "还没有可浏览的工作区。选择一个项目文件夹,即可在这里查看目录文件。",
				"empty.add": "+ 选择文件夹作为工作区",
				"loading.ws": "正在加载工作区…",
				hit: "匹配 {n} 项",
				"hit.none": "没有匹配「{q}」的文件(搜索范围:已加载目录)",
				truncated: "已截断,仅显示前 {n} 项",
				loading: "加载中…",
				"load.fail": "加载失败: ",
				read: "读取中…",
				"read.fail": "读取失败: ",
				"too.large": "文件过大({s}),仅支持插入引用",
				binary: "二进制文件,仅支持插入引用",
				"btn.ref": "插入引用",
				"btn.content": "插入内容",
				"btn.content.tip": "把文件内容插入输入框",
				"btn.content.no": "文件过大或二进制,无法内联",
				"sidebar.tooltip": "工作区文件",
				"sidebar.label": "文件",
				refresh: "刷新",
				close: "关闭",
				"fullscreen.on": "全屏",
				"fullscreen.off": "退出全屏",
				"close.preview": "关闭预览",
				"row.tip": "点击预览,拖拽到输入框插入",
				"insert.tip": "插入引用",
				"drop.hint": "松开以插入文件引用到输入框",
				"drop.hint.dir": "松开以插入目录树",
				"add.ws": "添加工作区",
				"dir.tree.fail": "目录树生成失败: ",
				"sel.count": "已选 {n} 项",
				"sel.insert": "插入所选",
				"sel.clear": "清除",
				"preview.page": "第 {n} 页",
				"preview.lines": "{n} 行",
				"preview.prev": "上一页",
				"preview.next": "下一页",
				"font.dec": "缩小字体",
				"font.inc": "放大字体",
				"font.reset": "重置字体大小",
				"edit": "编辑",
				"edit.save": "保存",
				"edit.discard": "放弃",
				"edit.cancel": "取消",
				"edit.dirty": "已修改",
				"edit.saving": "保存中…",
				"edit.save.fail": "保存失败: ",
				"edit.save.ok": "已保存",
				"edit.confirm.discard": "放弃修改？",
				"edit.readonly": "只读文件",
				"share.tip": "插入到对话 (@引用)",
				"tab.files": "文件",
				"tab.preview": "预览",
				"tab.settings": "设置",
				"md.source": "源码",
				"md.rendered": "渲染",
				"md.source.tip": "查看 Markdown 源码",
				"md.rendered.tip": "查看渲染效果",
				"html.source": "源码",
				"html.rendered": "渲染",
				"html.source.tip": "查看 HTML 源码",
				"html.rendered.tip": "查看渲染效果",
				"mermaid.render": "渲染图表",
				"mermaid.loading": "图表加载中…",
				"mermaid.source": "看源码",
				"mermaid.diagram": "看图表",
				"mermaid.fit": "适应宽度",
				"mermaid.full": "实际尺寸",
				"mermaid.retry": "重试",
				"mermaid.fail": "图表渲染失败: ",
				"zoom.close": "关闭",
				"zoom.hint": "点击任意处或按 Esc 关闭",
				"mermaid.zoom": "放大",
				"md.image.zoom": "放大图片",
				"md.image": "图片",
				"md.image.render": "渲染图片",
				"md.image.loading": "图片加载中…",
				"md.image.retry": "重试",
				"md.image.fail": "图片加载失败（路径不存在或不在工作区内）",
				"preview.empty": "还没有预览。点击任意文件行，即可在这里查看。",
				"resize.tip": "左下角拖拽调整大小，双击恢复自动",
				"settings.title": "面板设置",
				"settings.general": "通用",
				"settings.hideNoise": "隐藏噪声目录",
				"settings.hideNoise.desc": ". 开头目录 · node_modules · dist 等",
				"settings.showSize": "显示文件大小",
				"settings.refStyle": "文件引用格式",
				"settings.refStyle.rel": "相对路径",
				"settings.refStyle.abs": "绝对路径",
				"settings.restore": "恢复默认",
				"settings.note": "配置在本次会话内生效,重启插件后恢复默认。",
				"settings.nav": "工作区文件",
				"settings.version": "版本 v{ver}",
				"settings.open": "文件打开",
				"settings.takeover": "接管默认文件打开",
				"settings.takeover.desc": "会话里点击文件(含已修改文件)时直接在本插件弹窗的「预览」页打开;关闭交回 DSH 内置预览(已打开的标签不受影响)",
				"settings.autoRefresh": "文件变更自动重载",
				"settings.autoRefresh.desc": "文件被外部修改时自动刷新预览;编辑中未保存则只提醒",
				"takeover.changed": "文件已变更",
				"takeover.reloadNow": "立即重载",
				"takeover.reload": "重载",
				"takeover.dir": "这是一个文件夹(地址指向工作区根目录),没有可显示的文件内容。",
				"takeover.outside": "该文件不在会话工作区内,本插件无法读取。",
				"preview.outside": "该文件不在工作区内",
				"takeover.invalid": "无法识别的文件地址。",
				"takeover.noroot": "尚不知道该会话的工作区目录,无法读取文件。",
				"drawer.branch": "当前分支：{name}",
				"drawer.branchDetached": "游离 HEAD（{sha}）",
				"review.title": "第 {turn} 轮的修改",
				"review.selectFile": "选择文件",
				"review.unified": "统一视图",
				"review.split": "双列视图",
				"review.wrap": "自动换行",
				"review.nowrap": "不换行",
				"review.openFile": "打开文件本身",
				"review.openFileAria": "打开文件本身：{name}",
				"review.directHint": "点此直接打开文件；对比只是辅助",
				"review.loading": "加载中…",
				"review.missing": "这轮修改已不可用（会话已结束或记录已清理）。",
				"review.binary": "二进制文件",
				"review.oversized": "文件过大，仅列出不显示对比",
				"review.created": "新建文件",
				"review.deleted": "已删除",
				"review.unchanged": "无文本差异",
				"review.retry": "重试",
				"review.loadFail": "对比加载失败: ",
				"review.switchFile": "切换文件",
				"review.previous": "上一文件",
				"review.next": "下一文件",
				"review.added": "+{n}",
				"review.deletedLines": "-{n}",
				"star.ask": "⭐ 授人 Star，手留余香",
				"star.cta": "★ 给一颗 Star",
				"drawer.tip": "文件目录",
				"drawer.open": "打开文件抽屉",
				"drawer.label": "工作区文件",
				"ops.copy": "复制",
				"ops.cut": "剪切",
				"ops.paste": "粘贴",
				"ops.rename": "改名",
				"ops.delete": "删除",
				"ops.confirm.delete": "确定删除选中的 {n} 项？此操作不可撤销。",
				"ops.fail": "操作失败: ",
				"ops.err.exists": "目标已存在同名项，未做任何改动",
				"ops.err.intoSelf": "不能把目录放到它自己内部",
				"ops.err.duplicate": "多个来源重名，未做任何改动",
				"ops.err.badName": "名字无效（不能含 / 或控制字符）",
				"ops.err.invalid": "路径或目标无效",
				"ops.err.root": "剪贴板来自另一个工作区，无法在此粘贴"
			},
			en: {
				"panel.title": "Workspace Files",
				"ws.current": "Current dir",
				"search.ph": "Search files (loaded dirs only)…",
				hint: "Right-click/long-press: copy/cut/paste/rename/delete | Click file: preview | ↙ or drag: insert | Shift/Ctrl + click: multi-select",
				"empty.title": "No browsable workspace yet. Pick a project folder to view its files.",
				"empty.add": "+ Choose a folder as workspace",
				"loading.ws": "Loading workspaces…",
				hit: "{n} match(es)",
				"hit.none": "No files match \"{q}\" (search covers loaded dirs)",
				truncated: "Truncated: showing the first {n}",
				loading: "Loading…",
				"load.fail": "Load failed: ",
				read: "Reading…",
				"read.fail": "Read failed: ",
				"too.large": "File too large ({s}); reference only",
				binary: "Binary file; reference only",
				"btn.ref": "Insert reference",
				"btn.content": "Insert content",
				"btn.content.tip": "Insert the file content into the composer",
				"btn.content.no": "Too large or binary — cannot inline",
				"sidebar.tooltip": "Workspace Files",
				"sidebar.label": "Files",
				refresh: "Refresh",
				close: "Close",
				"fullscreen.on": "Fullscreen",
				"fullscreen.off": "Exit fullscreen",
				"close.preview": "Close preview",
				"row.tip": "click to preview; drag to the composer to insert",
				"insert.tip": "Insert reference",
				"drop.hint": "Release to insert the file reference into the composer",
				"drop.hint.dir": "Release to insert the folder tree",
				"add.ws": "Add workspace",
				"dir.tree.fail": "Folder tree failed: ",
				"sel.count": "{n} selected",
				"sel.insert": "Insert",
				"sel.clear": "Clear",
				"preview.page": "Page {n}",
				"preview.lines": "{n} lines",
				"preview.prev": "Previous page",
				"preview.next": "Next page",
				"font.dec": "Decrease font size",
				"font.inc": "Increase font size",
				"font.reset": "Reset font size",
				"edit": "Edit",
				"edit.save": "Save",
				"edit.discard": "Discard",
				"edit.cancel": "Cancel",
				"edit.dirty": "Modified",
				"edit.saving": "Saving…",
				"edit.save.fail": "Save failed: ",
				"edit.save.ok": "Saved",
				"edit.confirm.discard": "Discard changes?",
				"edit.readonly": "Read-only",
				"share.tip": "Insert into chat (@reference)",
				"tab.files": "Files",
				"tab.preview": "Preview",
				"tab.settings": "Settings",
				"md.source": "Source",
				"md.rendered": "Rendered",
				"md.source.tip": "View Markdown source",
				"md.rendered.tip": "View rendered output",
				"html.source": "Source",
				"html.rendered": "Rendered",
				"html.source.tip": "View HTML source",
				"html.rendered.tip": "View rendered output",
				"mermaid.render": "Render diagram",
				"mermaid.loading": "Loading diagram…",
				"mermaid.source": "Source",
				"mermaid.diagram": "Diagram",
				"mermaid.fit": "Fit width",
				"mermaid.full": "Actual size",
				"mermaid.retry": "Retry",
				"mermaid.fail": "Diagram render failed: ",
				"zoom.close": "Close",
				"zoom.hint": "Click anywhere or press Esc to close",
				"mermaid.zoom": "Zoom",
				"md.image.zoom": "Zoom image",
				"md.image": "Image",
				"md.image.render": "Render image",
				"md.image.loading": "Loading image…",
				"md.image.retry": "Retry",
				"md.image.fail": "Image failed to load (missing or outside the workspace)",
				"preview.empty": "No preview yet. Click any file row to view it here.",
				"resize.tip": "Drag from the corner to resize, double-click to reset",
				"settings.title": "Panel settings",
				"settings.general": "General",
				"settings.hideNoise": "Hide noise dirs",
				"settings.hideNoise.desc": "dot-dirs · node_modules · dist …",
				"settings.showSize": "Show file sizes",
				"settings.refStyle": "File reference format",
				"settings.refStyle.rel": "Relative path",
				"settings.refStyle.abs": "Absolute path",
				"settings.restore": "Reset to defaults",
				"settings.note": "Settings apply for this run; they reset when the plugin restarts.",
				"settings.nav": "Workspace Explorer",
				"settings.version": "Version v{ver}",
				"settings.open": "File opening",
				"settings.takeover": "Take over default file opening",
				"settings.takeover.desc": "Clicking a file in a session (including changed files) opens it directly in this popup’s Preview tab; off returns to the built-in preview (already-open tabs unaffected)",
				"settings.autoRefresh": "Auto-reload on file change",
				"settings.autoRefresh.desc": "Refresh the preview when the file changes externally; unsaved edits only get a notice",
				"takeover.changed": "File changed",
				"takeover.reloadNow": "Reload now",
				"takeover.reload": "Reload",
				"takeover.dir": "This is a folder (the address points at the workspace root); there is no file content to show.",
				"takeover.outside": "This file is outside the session workspace and cannot be read here.",
				"preview.outside": "Outside the workspace",
				"takeover.invalid": "Unrecognized file address.",
				"takeover.noroot": "This session’s workspace directory is not known yet, so the file cannot be read.",
				"drawer.branch": "Branch: {name}",
				"drawer.branchDetached": "Detached HEAD ({sha})",
				"review.title": "Turn {turn} changes",
				"review.selectFile": "Select file",
				"review.unified": "Unified view",
				"review.split": "Split view",
				"review.wrap": "Wrap lines",
				"review.nowrap": "No wrap",
				"review.openFile": "Open the file itself",
				"review.openFileAria": "Open the file itself: {name}",
				"review.directHint": "Click to open the file directly; comparison is auxiliary",
				"review.loading": "Loading…",
				"review.missing": "This turn’s changes are no longer available (session ended or record cleaned up).",
				"review.binary": "Binary file",
				"review.oversized": "File too large; listed only, no comparison",
				"review.created": "New file",
				"review.deleted": "Deleted file",
				"review.unchanged": "No text differences",
				"review.retry": "Retry",
				"review.loadFail": "Comparison failed to load: ",
				"review.switchFile": "Switch file",
				"review.previous": "Previous file",
				"review.next": "Next file",
				"review.added": "+{n}",
				"review.deletedLines": "-{n}",
				"star.ask": "⭐ Give Stars, keep the fragrance",
				"star.cta": "★ Give a Star",
				"drawer.tip": "Files",
				"drawer.open": "Open files drawer",
				"drawer.label": "Workspace Files",
				"ops.copy": "Copy",
				"ops.cut": "Cut",
				"ops.paste": "Paste",
				"ops.rename": "Rename",
				"ops.delete": "Delete",
				"ops.confirm.delete": "Delete {n} selected item(s)? This cannot be undone.",
				"ops.fail": "Operation failed: ",
				"ops.err.exists": "A target with the same name exists; nothing was changed",
				"ops.err.intoSelf": "A folder cannot be moved or copied into itself",
				"ops.err.duplicate": "Sources share a target name; nothing was changed",
				"ops.err.badName": "Invalid name (no / or control characters)",
				"ops.err.invalid": "Invalid path or target",
				"ops.err.root": "The clipboard belongs to another workspace; paste here is unavailable"
			}
		};
		let trImpl = (k, vars) => {
			let s = DICTS.zh[k] ?? k;
			if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]));
			return s;
		};
		function tr(k, vars) {
			return trImpl(k, vars);
		}
		function rebindLocale(next) {
			const prev = trImpl;
			trImpl = next;
			return () => {
				trImpl = prev;
			};
		}
		function makeLocaleTr(bound) {
			return (k, vars) => {
				let s = bound(k);
				if (typeof s !== "string" || s === k) s = DICTS.zh[k] ?? k;
				if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]));
				return s;
			};
		}
		// \0dsh-css:panel.module.css.mjs
		const css = ".lu77XG_dshwe-layer{z-index:100;pointer-events:none;position:fixed;inset:0}.lu77XG_dshwe-popup{background:var(--dsw-alias-bg-layer-2,#262626);border:1px solid var(--dsw-alias-border-inverted,#80808047);width:384px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px #00000059);color:var(--dsw-alias-label-primary,#e8e8e8);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,#80808066);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,#80808099);pointer-events:auto;opacity:0;transform-origin:100% 0;border-radius:16px;flex-direction:column;font:13px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif;transition:opacity .18s,transform .18s,width .22s;display:flex;position:fixed;right:16px;overflow:hidden;transform:translateY(-8px)scale(.98)}.lu77XG_dshwe-popup-on{opacity:1;transform:translateY(0)scale(1)}.lu77XG_dshwe-popup-full{transform-origin:0 0;right:auto!important}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-popup{transition:none}}.lu77XG_dshwe-popup .lu77XG_dshwe-panel{width:auto;height:auto;min-height:0;box-shadow:none;pointer-events:auto;border:0;border-radius:0;flex:1;position:static;top:auto;bottom:auto;right:auto}.lu77XG_dshwe-hicon{border:1px solid var(--dsw-alias-border-l2,#80808059);height:32px;color:var(--dsw-alias-label-primary,#e8e8e8);cursor:pointer;background:0 0;border-radius:18px;flex:none;justify-content:center;align-items:center;gap:4px;padding:6px 12px;font-size:13px;font-weight:400;line-height:20px;display:inline-flex}.lu77XG_dshwe-hicon span,.lu77XG_dshwe-hicon svg{flex:none}.lu77XG_dshwe-hicon span{white-space:nowrap}.lu77XG_dshwe-hicon:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-hicon-on{color:var(--dsw-alias-state-business-primary,#4176e6);border-color:#4176e680}.lu77XG_dshwe-panel{pointer-events:auto;background:var(--dsw-alias-bg-layer-2,#262626);border:0;border-left:1px solid var(--dsw-alias-border-inverted,#80808047);width:384px;height:calc(100dvh - 96px);min-height:320px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px #00000040);color:var(--dsw-alias-label-primary,#e8e8e8);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,#80808066);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,#80808099);border-radius:0 0 0 20px;flex-direction:column;font:13px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif;display:flex;position:fixed;top:0;bottom:auto;right:0;overflow:hidden}.lu77XG_dshwe-head{border-bottom:1px solid var(--dsw-alias-border-l3,#80808033);flex:none;align-items:center;gap:8px;padding:8px 12px 8px 14px;display:flex}.lu77XG_dshwe-head-ico{color:var(--dsw-alias-state-business-primary,#4176e6);flex:none;display:inline-flex}.lu77XG_dshwe-title{white-space:nowrap;text-align:left;text-overflow:ellipsis;direction:rtl;flex:1;min-width:0;font-size:13px;font-weight:600;overflow:hidden}.lu77XG_dshwe-icobtn{color:var(--dsw-alias-label-secondary,#9a9a9a);cursor:pointer;background:0 0;border:0;border-radius:8px;flex:none;justify-content:center;align-items:center;width:28px;height:28px;display:inline-flex}.lu77XG_dshwe-icobtn:hover{background:var(--dsw-alias-interactive-bg-hover,#80808024);color:var(--dsw-alias-label-primary,#e8e8e8)}.lu77XG_dshwe-closebtn{color:var(--dsw-alias-label-primary,#e8e8e8);cursor:pointer;background:0 0;border:0;border-radius:10px;flex:none;justify-content:center;align-items:center;width:36px;height:36px;display:inline-flex}.lu77XG_dshwe-closebtn:hover{background:var(--dsw-alias-interactive-bg-hover,#80808038);color:var(--dsw-alias-state-error-primary,#e5484d)}.lu77XG_dshwe-closebtn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-filter{min-width:0;height:30px;color:var(--dsw-alias-label-primary,#e8e8e8);border:1px solid var(--dsw-alias-border-l2,#80808059);font:inherit;background:0 0;border-radius:8px;outline:none;flex:1;padding:0 8px;font-size:12.5px}.lu77XG_dshwe-filter:focus-visible{border-color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-filter::placeholder{color:var(--dsw-alias-label-caption,#8a8a8a)}.lu77XG_dshwe-filterrow{align-items:center;gap:6px;padding:0 16px 6px;display:flex}.lu77XG_dshwe-filter-clear{color:var(--dsw-alias-label-secondary,#9a9a9a);cursor:pointer;background:0 0;border:0;border-radius:6px;flex:none;justify-content:center;align-items:center;width:26px;height:26px;display:inline-flex}.lu77XG_dshwe-filter-clear:hover{color:var(--dsw-alias-label-primary,#e8e8e8);background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-addbtn{border:1px solid var(--dsw-alias-border-l2,#80808059);height:30px;color:var(--dsw-alias-label-secondary,#9a9a9a);font:inherit;cursor:pointer;background:0 0;border-radius:8px;flex:none;align-items:center;gap:3px;padding:0 10px;font-size:12.5px;display:inline-flex}.lu77XG_dshwe-addbtn:hover{color:var(--dsw-alias-label-primary,#e8e8e8);background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-hintline{color:var(--dsw-alias-label-caption,#8a8a8a);align-items:center;gap:6px;padding:0 18px 8px;font-size:11px;display:flex}.lu77XG_dshwe-operr{color:var(--dsw-alias-state-error-primary,#e5484d);align-items:center;gap:6px;padding:4px 12px 6px;font-size:11.5px;display:flex}.lu77XG_dshwe-operr span{flex:1;min-width:0}.lu77XG_dshwe-menu{z-index:60;background:var(--dsw-alias-bg-layer-1,#222);border:1px solid var(--dsw-alias-border-l2,#80808059);min-width:132px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px #00000059);border-radius:10px;flex-direction:column;gap:2px;padding:4px;display:flex;position:absolute}.lu77XG_dshwe-menu button{color:var(--dsw-alias-label-primary,#e8e8e8);text-align:left;cursor:pointer;font:inherit;background:0 0;border:0;border-radius:6px;padding:6px 10px;font-size:12.5px}.lu77XG_dshwe-menu button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#80808024)}.lu77XG_dshwe-menu button:disabled{opacity:.4;cursor:not-allowed}.lu77XG_dshwe-menu button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-menu button.lu77XG_dshwe-menu-danger{color:var(--dsw-alias-state-error-primary,#e5484d)}.lu77XG_dshwe-rename-input{background:var(--dsw-alias-bg-layer-1,#222);min-width:0;height:24px;color:var(--dsw-alias-label-primary,#e8e8e8);border:1px solid var(--dsw-alias-state-business-primary,#4176e6);font:inherit;border-radius:6px;outline:none;flex:1;padding:0 6px;font-size:12.5px}.lu77XG_dshwe-tree{flex:1;padding:2px 6px 10px;scroll-padding-bottom:30px;overflow:auto}.lu77XG_dshwe-tree:after{content:\"\";flex:none;height:30px;display:block}.lu77XG_dshwe-row{cursor:pointer;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;white-space:nowrap;box-sizing:border-box;text-align:left;width:100%;max-width:100%;color:inherit;font:inherit;background:0 0;border:0;border-radius:10px;align-items:center;gap:5px;padding:4.5px 10px;display:flex;overflow:hidden}.lu77XG_dshwe-row:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-row-file{cursor:grab}.lu77XG_dshwe-row-file:active{cursor:grabbing}.lu77XG_dshwe-chev-slot{flex:none;justify-content:center;align-items:center;width:14px;display:inline-flex}.lu77XG_dshwe-chev{color:var(--dsw-alias-label-dimmed,#777);transition:transform .16s;display:inline-flex}.lu77XG_dshwe-chev-on{transform:rotate(90deg)}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-chev{transition:none}}.lu77XG_dshwe-ico{flex:none;justify-content:center;align-items:center;display:inline-flex}.lu77XG_dshwe-folder-svg{color:#dcb67a}.lu77XG_dshwe-name{text-overflow:ellipsis;flex:1;min-width:0;font-size:12.5px;overflow:hidden}.lu77XG_dshwe-row-dir .lu77XG_dshwe-name{font-weight:600}.lu77XG_dshwe-row-sel{box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,#4176e6);background:#4176e629}.lu77XG_dshwe-row-sel:hover{background:#4176e63d}.lu77XG_dshwe-selbar{border-top:1px solid var(--dsw-alias-border-l3,#80808033);background:var(--dsw-alias-bg-layer-1,#222);flex:none;align-items:center;gap:8px;padding:8px 14px;display:flex}.lu77XG_dshwe-selbar-count{min-width:0;color:var(--dsw-alias-label-primary,#e8e8e8);font-variant-numeric:tabular-nums;flex:1;font-size:12px}.lu77XG_dshwe-pager-btn{border:1px solid var(--dsw-alias-border-l2,#80808059);width:24px;height:24px;color:var(--dsw-alias-label-secondary,#9a9a9a);font:inherit;cursor:pointer;background:0 0;border-radius:8px;flex:none;justify-content:center;align-items:center;font-size:14px;line-height:1;display:inline-flex}.lu77XG_dshwe-pager-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary,#e8e8e8);background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-pager-btn:disabled{opacity:.4;cursor:not-allowed}.lu77XG_dshwe-size{color:var(--dsw-alias-label-caption,#8a8a8a);font-variant-numeric:tabular-nums;flex:none;padding-left:6px;font-size:11px}.lu77XG_dshwe-file-ico-btn{cursor:pointer;color:inherit;background:0 0;border:0;border-radius:6px;flex:none;justify-content:center;align-items:center;padding:2px;transition:background .12s;display:inline-flex}.lu77XG_dshwe-file-ico-btn:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-file-ico-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-share-btn{cursor:pointer;width:26px;height:26px;color:var(--dsw-alias-label-secondary,#9a9a9a);background:0 0;border:0;border-radius:6px;flex:none;justify-content:center;align-items:center;transition:background .12s,color .12s;display:inline-flex}.lu77XG_dshwe-share-btn:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f);color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-share-btn-on{color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-share-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-preview-btn{cursor:pointer;width:26px;height:26px;color:var(--dsw-alias-label-secondary,#9a9a9a);background:0 0;border:0;border-radius:6px;flex:none;justify-content:center;align-items:center;transition:background .12s,color .12s;display:inline-flex}.lu77XG_dshwe-preview-btn:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f);color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-preview-btn-on{color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-preview-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-row-active{background:#4176e614}.lu77XG_dshwe-row-active:hover{background:#4176e624}.lu77XG_dshwe-row-armed{box-shadow:0 2px 8px #00000038, inset 2px 0 0 var(--dsw-alias-state-business-primary,#4176e6);background:#4176e638;transform:translateY(-1px)}.lu77XG_dshwe-row-drop-target{box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,#4176e6), 0 0 0 1px #4176e673;background:#4176e647!important}.lu77XG_dshwe-row-preview-dot{background:var(--dsw-alias-state-business-primary,#4176e6);border-radius:50%;flex:none;width:6px;height:6px;margin-left:4px}.lu77XG_dshwe-note{color:var(--dsw-alias-label-caption,#8a8a8a);align-items:center;gap:8px;padding:6px 16px;font-size:12px;display:flex}.lu77XG_dshwe-note-err{color:var(--dsw-alias-state-error-primary,#e5484d)}.lu77XG_dshwe-spin{border:2px solid var(--dsw-alias-border-l2,#80808066);border-top-color:var(--dsw-alias-state-business-primary,#4176e6);border-radius:50%;flex:none;width:13px;height:13px;animation:.7s linear infinite lu77XG_dshwe-spin}@keyframes lu77XG_dshwe-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-spin{animation-duration:1.6s}}.lu77XG_dshwe-empty{color:var(--dsw-alias-label-secondary,#9a9a9a);flex-direction:column;align-items:flex-start;gap:12px;padding:20px 18px;font-size:12.5px;display:flex}.lu77XG_dshwe-empty-ico{color:var(--dsw-alias-label-dimmed,#777);opacity:.8}.lu77XG_dshwe-body{flex:1;min-height:0;display:flex;overflow:hidden}.lu77XG_dshwe-tree-col{flex-direction:column;flex:1;min-width:0;display:flex;overflow:hidden}.lu77XG_dshwe-preview-tab{flex-direction:column;flex:1;min-height:0;display:flex;overflow:hidden}.lu77XG_dshwe-preview-slot{border-right:1px solid var(--dsw-alias-border-l3,#80808033);background:var(--dsw-alias-bg-layer-1,#222);flex-direction:column;flex:none;width:340px;animation:.2s lu77XG_dshwe-slide-in;display:flex}@keyframes lu77XG_dshwe-slide-in{0%{opacity:0;width:0}to{opacity:1;width:340px}}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-preview-slot{animation:none}}.lu77XG_dshwe-resize-corner{cursor:nesw-resize;touch-action:none;z-index:2;justify-content:flex-start;align-items:flex-end;width:30px;height:30px;padding:6px;display:flex;position:absolute;bottom:0;left:0}.lu77XG_dshwe-resize-corner-bar{border-left:3px solid var(--dsw-alias-border-l2,#80808066);border-bottom:3px solid var(--dsw-alias-border-l2,#80808066);opacity:.7;border-bottom-left-radius:6px;width:16px;height:16px}.lu77XG_dshwe-resize-corner:hover .lu77XG_dshwe-resize-corner-bar{border-color:var(--dsw-alias-state-business-primary,#4176e6);opacity:1}.lu77XG_dshwe-preview-panel{flex-direction:column;flex:1;min-width:0;display:flex;overflow:hidden}.lu77XG_dshwe-preview-head{flex-wrap:wrap;flex:none;align-items:center;gap:6px;padding:10px 12px 6px;display:flex}.lu77XG_dshwe-preview-name{text-overflow:ellipsis;white-space:nowrap;min-width:0;font-size:12.5px;font-weight:600;overflow:hidden}.lu77XG_dshwe-preview-meta{color:var(--dsw-alias-label-caption,#8a8a8a);flex:none;font-size:11px}.lu77XG_dshwe-outside-tag{color:#c9a227;white-space:nowrap;background:#c9a22724;border:1px solid #c9a22773;border-radius:999px;flex:none;padding:1px 8px;font-size:11px;line-height:18px}.lu77XG_dshwe-preview-pre{color:var(--dsw-alias-label-primary,#e8e8e8);white-space:pre;flex:1;margin:0;padding:4px 12px 10px;font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:auto}.lu77XG_dshwe-tabpage{flex-direction:column;flex:1;height:100%;min-height:0;display:flex;overflow:hidden}.lu77XG_dshwe-changedbar{color:var(--dsw-alias-label-secondary,#c9a227);border-bottom:1px solid var(--dsw-alias-border-l3,#80808033);background:#c9a2271a;flex:none;align-items:center;gap:8px;padding:6px 12px;font-size:12px;display:flex}.lu77XG_dshwe-preview-pre [data-dshwe-line=\"1\"]{background:#4176e638}.lu77XG_dshwe-review-select{border:1px solid var(--dsw-alias-border-l2,#80808059);max-width:280px;height:28px;color:inherit;background:0 0;border-radius:8px;flex:none;padding:0 6px;font-size:12px}.lu77XG_dshwe-diff{flex:1;min-height:0;padding:4px 12px 10px;font:11.5px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:auto}.lu77XG_dshwe-diff-hunk{margin:0 0 12px}.lu77XG_dshwe-diff-hunkhead{color:var(--dsw-alias-label-caption,#8a8a8a);padding:2px 0}.lu77XG_dshwe-diff-row{white-space:pre;display:flex}.lu77XG_dshwe-diff-no{text-align:right;width:38px;color:var(--dsw-alias-label-dimmed,#777);user-select:none;flex:none;padding-right:8px}.lu77XG_dshwe-diff-sign{text-align:center;user-select:none;flex:none;width:14px}.lu77XG_dshwe-diff-text{white-space:pre}.lu77XG_dshwe-diff-wrap{white-space:pre-wrap;overflow-wrap:anywhere}.lu77XG_dshwe-diff-add{background:#34a85324}.lu77XG_dshwe-diff-del{background:#d9302524}.lu77XG_dshwe-diff-splitrow{display:flex}.lu77XG_dshwe-diff-cell{white-space:pre;text-overflow:ellipsis;flex:1;min-width:0;padding:0 6px;overflow:hidden}.lu77XG_dshwe-md{color:var(--dsw-alias-label-primary,#e8e8e8);overflow-wrap:anywhere;flex:1;margin:0;padding:6px 14px 12px;font-size:12.5px;line-height:1.65;overflow:auto}.lu77XG_dshwe-md>:first-child{margin-top:2px}.lu77XG_dshwe-md-h{border-bottom:1px solid var(--dsw-alias-border-l3,#80808033);margin:12px 0 6px;padding-bottom:4px;font-weight:700;line-height:1.4}.lu77XG_dshwe-md-h1{font-size:17px}.lu77XG_dshwe-md-h2{font-size:15px}.lu77XG_dshwe-md-h3{border-bottom:0;padding-bottom:0;font-size:13.5px}.lu77XG_dshwe-md-h4,.lu77XG_dshwe-md-h5,.lu77XG_dshwe-md-h6{color:var(--dsw-alias-label-secondary,#9a9a9a);border-bottom:0;padding-bottom:0;font-size:12.5px}.lu77XG_dshwe-md-p{margin:6px 0}.lu77XG_dshwe-md-code{background:var(--dsw-alias-interactive-bg-hover,#80808024);border-radius:5px;padding:1px 5px;font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}.lu77XG_dshwe-md-pre{background:var(--dsw-alias-bg-layer-1,#222);border:1px solid var(--dsw-alias-border-l3,#80808033);white-space:pre;border-radius:10px;margin:8px 0;padding:10px 12px;font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;position:relative;overflow:auto}.lu77XG_dshwe-md-pre code{background:0 0;padding:0}.lu77XG_dshwe-md-lang{color:var(--dsw-alias-label-caption,#8a8a8a);font:10px/1.4 -apple-system,Segoe UI,sans-serif;position:absolute;top:6px;right:10px}.lu77XG_dshwe-md-quote{border-left:3px solid var(--dsw-alias-state-business-primary,#4176e6);color:var(--dsw-alias-label-secondary,#9a9a9a);margin:8px 0;padding:2px 0 2px 12px}.lu77XG_dshwe-md-quote>:first-child{margin-top:0}.lu77XG_dshwe-md-quote>:last-child{margin-bottom:0}.lu77XG_dshwe-md-ul,.lu77XG_dshwe-md-ol,.lu77XG_dshwe-md-task{margin:6px 0;padding-left:22px}.lu77XG_dshwe-md-ul li,.lu77XG_dshwe-md-ol li,.lu77XG_dshwe-md-task li{margin:3px 0}.lu77XG_dshwe-md-ul li::marker,.lu77XG_dshwe-md-ol li::marker{color:var(--dsw-alias-label-caption,#8a8a8a)}.lu77XG_dshwe-md-task{padding-left:4px;list-style:none}.lu77XG_dshwe-md-check{border:1px solid var(--dsw-alias-border-l2,#80808066);color:#fff;vertical-align:-1px;border-radius:4px;justify-content:center;align-items:center;width:14px;height:14px;margin-right:7px;font-size:10px;line-height:1;display:inline-flex}.lu77XG_dshwe-md-check-on{background:var(--dsw-alias-state-business-primary,#4176e6);border-color:#0000}.lu77XG_dshwe-md-hr{border:0;border-top:1px solid var(--dsw-alias-border-l3,#80808033);margin:12px 0}.lu77XG_dshwe-md-link{color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-md-imgblock{border:1px solid var(--dsw-alias-border-l3,#80808033);background:var(--dsw-alias-bg-layer-1,#222);border-radius:10px;margin:8px 0;display:block;overflow:hidden}.lu77XG_dshwe-md-imgbar{align-items:center;gap:8px;padding:6px 10px;display:flex}.lu77XG_dshwe-md-imgsrc{white-space:nowrap;text-overflow:ellipsis;min-width:0;color:var(--dsw-alias-label-secondary,#9a9a9a);flex:1;font-size:12px;overflow:hidden}.lu77XG_dshwe-md-img{cursor:zoom-in;border-radius:8px;max-width:100%;height:auto;margin:0 auto 10px;display:block}.lu77XG_dshwe-zoom{z-index:9999;cursor:zoom-out;box-sizing:border-box;background:#0a0a0cd1;justify-content:center;align-items:center;padding:48px 24px 24px;display:flex;position:fixed;inset:0;overflow:auto}.lu77XG_dshwe-zoom-hint{color:#ffffffbf;pointer-events:none;z-index:1;background:#00000073;border-radius:999px;padding:4px 12px;font-size:12px;position:fixed;top:14px;left:50%;transform:translate(-50%)}.lu77XG_dshwe-zoom-img{border-radius:8px;width:100%;height:auto}.lu77XG_dshwe-zoom-imgwrap{width:100%;margin:auto}.lu77XG_dshwe-zoom-svg{text-align:center;width:100%;max-width:calc(100vw - 48px);display:block;overflow:auto}.lu77XG_dshwe-zoom-svg svg{vertical-align:top;max-width:100%;height:auto;display:inline-block}.lu77XG_dshwe-md-imgerr{color:var(--dsw-alias-state-error-primary,#e5484d);padding-bottom:8px}.lu77XG_dshwe-mm{border:1px solid var(--dsw-alias-border-l3,#80808033);background:var(--dsw-alias-bg-layer-1,#222);border-radius:10px;margin:8px 0;overflow:hidden}.lu77XG_dshwe-mm-bar{justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;display:flex}.lu77XG_dshwe-mm-bar .lu77XG_dshwe-md-lang{position:static}.lu77XG_dshwe-mm-btns{align-items:center;gap:6px;display:flex}.lu77XG_dshwe-mm-svg{cursor:zoom-in;padding:4px 10px 10px;overflow:auto}.lu77XG_dshwe-mm-svg svg{cursor:zoom-in;max-width:100%;height:auto;margin:0 auto;display:block}.lu77XG_dshwe-mm-svg .lu77XG_mermaid{margin:0}.lu77XG_dshwe-mm-full .lu77XG_dshwe-mm-svg svg{max-width:none;margin:0}.lu77XG_dshwe-mm .lu77XG_dshwe-md-pre{margin:0 10px 10px}.lu77XG_dshwe-md-tablewrap{border:1px solid var(--dsw-alias-border-l3,#80808033);border-radius:10px;margin:8px 0;overflow:auto}.lu77XG_dshwe-md-table{border-collapse:collapse;width:100%;font-size:12px}.lu77XG_dshwe-md-table th,.lu77XG_dshwe-md-table td{border-bottom:1px solid var(--dsw-alias-border-l3,#80808033);text-align:left;vertical-align:top;padding:6px 10px}.lu77XG_dshwe-md-table thead th{background:var(--dsw-alias-bg-layer-1,#222);font-weight:600}.lu77XG_dshwe-md-table tbody tr:last-child td{border-bottom:0}.lu77XG_dshwe-prevbtn-on{color:var(--dsw-alias-state-business-primary,#4176e6);border-color:#4176e680}.lu77XG_dshwe-html{background:#fff;border:0;border-radius:10px;flex:1;align-self:stretch;width:auto;min-height:0;margin:2px 12px 10px}.lu77XG_dshwe-media-imgwrap{flex:1;justify-content:center;align-items:center;min-height:0;margin:6px 12px 10px;display:flex;overflow:hidden}.lu77XG_dshwe-media-img{object-fit:contain;cursor:zoom-in;background:0 0;border-radius:10px;max-width:100%;max-height:100%}.lu77XG_dshwe-zoom-imgwrap{flex:none;width:100%}.lu77XG_dshwe-media-pdf{background:#fff;border:0;border-radius:10px;flex:1;align-self:stretch;width:auto;min-height:0;margin:2px 12px 10px}.lu77XG_dshwe-media-av{border-radius:10px;flex:none;align-self:center;max-width:calc(100% - 24px);margin:10px 12px}.lu77XG_dshwe-preview-actions{flex:none;align-items:center;gap:8px;padding:0 12px 10px;display:flex}.lu77XG_dshwe-editor{resize:none;color:var(--dsw-alias-label-primary,#e8e8e8);white-space:pre;tab-size:2;background:0 0;border:0;outline:none;flex:1;padding:4px 12px 10px;font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:auto}.lu77XG_dshwe-editor:focus{outline:none}.lu77XG_dshwe-edit-saving{color:var(--dsw-alias-label-caption,#8a8a8a);font-size:11px}.lu77XG_dshwe-edit-saveerr{color:var(--dsw-alias-state-error-primary,#e5484d);text-overflow:ellipsis;white-space:nowrap;max-width:120px;font-size:11px;overflow:hidden}.lu77XG_dshwe-prevbtn{border:1px solid var(--dsw-alias-border-l2,#80808059);height:28px;color:var(--dsw-alias-label-secondary,#9a9a9a);font:inherit;cursor:pointer;background:0 0;border-radius:8px;flex:none;justify-content:center;align-items:center;padding:0 10px;font-size:12px;display:inline-flex}.lu77XG_dshwe-prevbtn:hover{color:var(--dsw-alias-label-primary,#e8e8e8);background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.lu77XG_dshwe-prevbtn:disabled{opacity:.45;cursor:not-allowed}.lu77XG_dshwe-hint{border:1.5px dashed var(--dsw-alias-state-business-primary,#4176e6);pointer-events:none;border-radius:20px;justify-content:center;align-items:center;display:flex;position:absolute;inset:10px}.lu77XG_dshwe-hint-chip{background:var(--dsw-alias-bg-layer-2,#262626);color:var(--dsw-alias-label-primary,#e8e8e8);box-shadow:var(--dsw-shadow-lv2,0 4px 12px #00000040);border-radius:999px;align-items:center;gap:7px;padding:9px 15px;font-size:13px;display:flex}.lu77XG_dshwe-hint-chip svg{color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-act{color:var(--dsw-alias-label-secondary,#9a9a9a);cursor:pointer;font:inherit;background:0 0;border:0;border-radius:8px;align-items:center;gap:6px;padding:5px 8px;display:inline-flex}.lu77XG_dshwe-act:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f);color:var(--dsw-alias-label-primary,#e8e8e8)}.lu77XG_dshwe-act-on{color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-row:focus-visible,.lu77XG_dshwe-hicon:focus-visible,.lu77XG_dshwe-icobtn:focus-visible,.lu77XG_dshwe-act:focus-visible,.lu77XG_dshwe-addbtn:focus-visible,.lu77XG_dshwe-prevbtn:focus-visible,.lu77XG_dshwe-file-ico-btn:focus-visible,.lu77XG_dshwe-share-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}.lu77XG_dshwe-tabs{border-bottom:1px solid var(--dsw-alias-border-l3,#80808033);flex:none;gap:2px;padding:0 14px;display:flex}.lu77XG_dshwe-tab{height:36px;color:var(--dsw-alias-label-secondary,#9a9a9a);font:inherit;cursor:pointer;background:0 0;border:0;border-radius:10px 10px 0 0;flex:1;justify-content:center;align-items:center;gap:6px;font-size:12.5px;font-weight:500;display:inline-flex;position:relative}.lu77XG_dshwe-tab:hover{color:var(--dsw-alias-label-primary,#e8e8e8);background:var(--dsw-alias-interactive-bg-hover,#80808014)}.lu77XG_dshwe-tab-on{color:var(--dsw-alias-label-primary,#e8e8e8)}.lu77XG_dshwe-tab-ind{background:var(--dsw-alias-state-business-primary,#4176e6);opacity:0;border-radius:999px;height:2px;transition:opacity .16s,transform .16s;position:absolute;bottom:-1px;left:24%;right:24%;transform:scaleX(.4)}.lu77XG_dshwe-tab-on .lu77XG_dshwe-tab-ind{opacity:1;transform:scaleX(1)}.lu77XG_dshwe-tab:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-tab-ind{transition:none}}.lu77XG_dshwe-tabbody{flex-direction:column;flex:1;min-height:0;display:flex}.lu77XG_dshwe-set{flex-direction:column;flex:1;gap:2px;padding:8px 16px 14px;display:flex;overflow:auto}.lu77XG_dshwe-setsec{letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-caption,#8a8a8a);padding:10px 4px 6px;font-size:11px;font-weight:600}.lu77XG_dshwe-setrow{border-radius:12px;align-items:center;gap:12px;padding:9px 10px;display:flex}.lu77XG_dshwe-setrow:hover{background:var(--dsw-alias-interactive-bg-hover,#8080800f)}.lu77XG_dshwe-setinfo{flex-direction:column;flex:1;gap:2px;min-width:0;display:flex}.lu77XG_dshwe-setlabel{color:var(--dsw-alias-label-primary,#e8e8e8);font-size:12.5px}.lu77XG_dshwe-setcap{color:var(--dsw-alias-label-caption,#8a8a8a);font-size:11px}.lu77XG_dshwe-switch{border:1px solid var(--dsw-alias-border-l2,#80808066);background:var(--dsw-alias-interactive-bg-hover,#8080802e);cursor:pointer;border-radius:999px;flex:none;width:34px;height:20px;padding:0;transition:background .15s,border-color .15s;position:relative}.lu77XG_dshwe-switch:after{content:\"\";background:var(--dsw-alias-label-secondary,#9a9a9a);border-radius:50%;width:14px;height:14px;transition:transform .15s;position:absolute;top:2px;left:2px}.lu77XG_dshwe-switch[aria-checked=true]{background:var(--dsw-alias-state-business-primary,#4176e6);border-color:#0000}.lu77XG_dshwe-switch[aria-checked=true]:after{background:#fff;transform:translate(14px)}@media (prefers-reduced-motion:reduce){.lu77XG_dshwe-switch,.lu77XG_dshwe-switch:after{transition:none}}.lu77XG_dshwe-setselect{min-width:118px;height:28px;color:var(--dsw-alias-label-primary,#e8e8e8);border:1px solid var(--dsw-alias-border-l2,#80808059);font:inherit;background:0 0;border-radius:8px;outline:none;flex:none;padding:0 8px;font-size:12px}.lu77XG_dshwe-setselect:focus-visible{border-color:var(--dsw-alias-state-business-primary,#4176e6)}.lu77XG_dshwe-setfoot{justify-content:flex-end;padding:8px 4px 2px;display:flex}.lu77XG_dshwe-setnote{color:var(--dsw-alias-label-dimmed,#777);padding:2px 10px 8px;font-size:11px}.lu77XG_dshwe-setpage{max-width:640px;padding:8px 8px 28px}.lu77XG_dshwe-star-section{border-top:1px solid var(--dsw-alias-border-l3,#80808033);padding:12px 10px 0}.lu77XG_dshwe-star-row{align-items:center;gap:12px;display:flex}.lu77XG_dshwe-star-info{flex-direction:column;flex:1;gap:2px;min-width:0;display:flex}.lu77XG_dshwe-star-label{color:var(--dsw-alias-label-primary,#e8e8e8);font-size:12.5px}.lu77XG_dshwe-star-link{border:1px solid var(--dsw-alias-border-l2,#80808059);height:28px;color:var(--dsw-alias-state-business-primary,#4176e6);font:inherit;cursor:pointer;white-space:nowrap;background:0 0;border-radius:8px;flex:none;justify-content:center;align-items:center;padding:0 12px;font-size:12px;text-decoration:none;transition:background .12s,color .12s;display:inline-flex}.lu77XG_dshwe-star-link:hover{background:var(--dsw-alias-interactive-bg-hover,#8080801f)}.dsw-text-ref,[data-text-ref]{background:#5a9e6f1f;border-radius:3px;padding:1px 3px;font-weight:500;transition:background .15s;color:#5a9e6f!important}.dsw-text-ref:hover,[data-text-ref]:hover{background:#5a9e6f38}";
		const tagId = "@doubleelec/dsh-file-pop/panel.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "@doubleelec/dsh-file-pop";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var _dsh_css_panel_module_css_default = {
			"dshwe-act": "lu77XG_dshwe-act",
			"dshwe-act-on": "lu77XG_dshwe-act-on",
			"dshwe-addbtn": "lu77XG_dshwe-addbtn",
			"dshwe-body": "lu77XG_dshwe-body",
			"dshwe-changedbar": "lu77XG_dshwe-changedbar",
			"dshwe-chev": "lu77XG_dshwe-chev",
			"dshwe-chev-on": "lu77XG_dshwe-chev-on",
			"dshwe-chev-slot": "lu77XG_dshwe-chev-slot",
			"dshwe-closebtn": "lu77XG_dshwe-closebtn",
			"dshwe-diff": "lu77XG_dshwe-diff",
			"dshwe-diff-add": "lu77XG_dshwe-diff-add",
			"dshwe-diff-cell": "lu77XG_dshwe-diff-cell",
			"dshwe-diff-del": "lu77XG_dshwe-diff-del",
			"dshwe-diff-hunk": "lu77XG_dshwe-diff-hunk",
			"dshwe-diff-hunkhead": "lu77XG_dshwe-diff-hunkhead",
			"dshwe-diff-no": "lu77XG_dshwe-diff-no",
			"dshwe-diff-row": "lu77XG_dshwe-diff-row",
			"dshwe-diff-sign": "lu77XG_dshwe-diff-sign",
			"dshwe-diff-splitrow": "lu77XG_dshwe-diff-splitrow",
			"dshwe-diff-text": "lu77XG_dshwe-diff-text",
			"dshwe-diff-wrap": "lu77XG_dshwe-diff-wrap",
			"dshwe-edit-saveerr": "lu77XG_dshwe-edit-saveerr",
			"dshwe-edit-saving": "lu77XG_dshwe-edit-saving",
			"dshwe-editor": "lu77XG_dshwe-editor",
			"dshwe-empty": "lu77XG_dshwe-empty",
			"dshwe-empty-ico": "lu77XG_dshwe-empty-ico",
			"dshwe-file-ico-btn": "lu77XG_dshwe-file-ico-btn",
			"dshwe-filter": "lu77XG_dshwe-filter",
			"dshwe-filter-clear": "lu77XG_dshwe-filter-clear",
			"dshwe-filterrow": "lu77XG_dshwe-filterrow",
			"dshwe-folder-svg": "lu77XG_dshwe-folder-svg",
			"dshwe-head": "lu77XG_dshwe-head",
			"dshwe-head-ico": "lu77XG_dshwe-head-ico",
			"dshwe-hicon": "lu77XG_dshwe-hicon",
			"dshwe-hicon-on": "lu77XG_dshwe-hicon-on",
			"dshwe-hint": "lu77XG_dshwe-hint",
			"dshwe-hint-chip": "lu77XG_dshwe-hint-chip",
			"dshwe-hintline": "lu77XG_dshwe-hintline",
			"dshwe-html": "lu77XG_dshwe-html",
			"dshwe-ico": "lu77XG_dshwe-ico",
			"dshwe-icobtn": "lu77XG_dshwe-icobtn",
			"dshwe-layer": "lu77XG_dshwe-layer",
			"dshwe-md": "lu77XG_dshwe-md",
			"dshwe-md-check": "lu77XG_dshwe-md-check",
			"dshwe-md-check-on": "lu77XG_dshwe-md-check-on",
			"dshwe-md-code": "lu77XG_dshwe-md-code",
			"dshwe-md-h": "lu77XG_dshwe-md-h",
			"dshwe-md-h1": "lu77XG_dshwe-md-h1",
			"dshwe-md-h2": "lu77XG_dshwe-md-h2",
			"dshwe-md-h3": "lu77XG_dshwe-md-h3",
			"dshwe-md-h4": "lu77XG_dshwe-md-h4",
			"dshwe-md-h5": "lu77XG_dshwe-md-h5",
			"dshwe-md-h6": "lu77XG_dshwe-md-h6",
			"dshwe-md-hr": "lu77XG_dshwe-md-hr",
			"dshwe-md-img": "lu77XG_dshwe-md-img",
			"dshwe-md-imgbar": "lu77XG_dshwe-md-imgbar",
			"dshwe-md-imgblock": "lu77XG_dshwe-md-imgblock",
			"dshwe-md-imgerr": "lu77XG_dshwe-md-imgerr",
			"dshwe-md-imgsrc": "lu77XG_dshwe-md-imgsrc",
			"dshwe-md-lang": "lu77XG_dshwe-md-lang",
			"dshwe-md-link": "lu77XG_dshwe-md-link",
			"dshwe-md-ol": "lu77XG_dshwe-md-ol",
			"dshwe-md-p": "lu77XG_dshwe-md-p",
			"dshwe-md-pre": "lu77XG_dshwe-md-pre",
			"dshwe-md-quote": "lu77XG_dshwe-md-quote",
			"dshwe-md-table": "lu77XG_dshwe-md-table",
			"dshwe-md-tablewrap": "lu77XG_dshwe-md-tablewrap",
			"dshwe-md-task": "lu77XG_dshwe-md-task",
			"dshwe-md-ul": "lu77XG_dshwe-md-ul",
			"dshwe-media-av": "lu77XG_dshwe-media-av",
			"dshwe-media-img": "lu77XG_dshwe-media-img",
			"dshwe-media-imgwrap": "lu77XG_dshwe-media-imgwrap",
			"dshwe-media-pdf": "lu77XG_dshwe-media-pdf",
			"dshwe-menu": "lu77XG_dshwe-menu",
			"dshwe-menu-danger": "lu77XG_dshwe-menu-danger",
			"dshwe-mm": "lu77XG_dshwe-mm",
			"dshwe-mm-bar": "lu77XG_dshwe-mm-bar",
			"dshwe-mm-btns": "lu77XG_dshwe-mm-btns",
			"dshwe-mm-full": "lu77XG_dshwe-mm-full",
			"dshwe-mm-svg": "lu77XG_dshwe-mm-svg",
			"dshwe-name": "lu77XG_dshwe-name",
			"dshwe-note": "lu77XG_dshwe-note",
			"dshwe-note-err": "lu77XG_dshwe-note-err",
			"dshwe-operr": "lu77XG_dshwe-operr",
			"dshwe-outside-tag": "lu77XG_dshwe-outside-tag",
			"dshwe-pager-btn": "lu77XG_dshwe-pager-btn",
			"dshwe-panel": "lu77XG_dshwe-panel",
			"dshwe-popup": "lu77XG_dshwe-popup",
			"dshwe-popup-full": "lu77XG_dshwe-popup-full",
			"dshwe-popup-on": "lu77XG_dshwe-popup-on",
			"dshwe-prevbtn": "lu77XG_dshwe-prevbtn",
			"dshwe-prevbtn-on": "lu77XG_dshwe-prevbtn-on",
			"dshwe-preview-actions": "lu77XG_dshwe-preview-actions",
			"dshwe-preview-btn": "lu77XG_dshwe-preview-btn",
			"dshwe-preview-btn-on": "lu77XG_dshwe-preview-btn-on",
			"dshwe-preview-head": "lu77XG_dshwe-preview-head",
			"dshwe-preview-meta": "lu77XG_dshwe-preview-meta",
			"dshwe-preview-name": "lu77XG_dshwe-preview-name",
			"dshwe-preview-panel": "lu77XG_dshwe-preview-panel",
			"dshwe-preview-pre": "lu77XG_dshwe-preview-pre",
			"dshwe-preview-slot": "lu77XG_dshwe-preview-slot",
			"dshwe-preview-tab": "lu77XG_dshwe-preview-tab",
			"dshwe-rename-input": "lu77XG_dshwe-rename-input",
			"dshwe-resize-corner": "lu77XG_dshwe-resize-corner",
			"dshwe-resize-corner-bar": "lu77XG_dshwe-resize-corner-bar",
			"dshwe-review-select": "lu77XG_dshwe-review-select",
			"dshwe-row": "lu77XG_dshwe-row",
			"dshwe-row-active": "lu77XG_dshwe-row-active",
			"dshwe-row-armed": "lu77XG_dshwe-row-armed",
			"dshwe-row-dir": "lu77XG_dshwe-row-dir",
			"dshwe-row-drop-target": "lu77XG_dshwe-row-drop-target",
			"dshwe-row-file": "lu77XG_dshwe-row-file",
			"dshwe-row-preview-dot": "lu77XG_dshwe-row-preview-dot",
			"dshwe-row-sel": "lu77XG_dshwe-row-sel",
			"dshwe-selbar": "lu77XG_dshwe-selbar",
			"dshwe-selbar-count": "lu77XG_dshwe-selbar-count",
			"dshwe-set": "lu77XG_dshwe-set",
			"dshwe-setcap": "lu77XG_dshwe-setcap",
			"dshwe-setfoot": "lu77XG_dshwe-setfoot",
			"dshwe-setinfo": "lu77XG_dshwe-setinfo",
			"dshwe-setlabel": "lu77XG_dshwe-setlabel",
			"dshwe-setnote": "lu77XG_dshwe-setnote",
			"dshwe-setpage": "lu77XG_dshwe-setpage",
			"dshwe-setrow": "lu77XG_dshwe-setrow",
			"dshwe-setsec": "lu77XG_dshwe-setsec",
			"dshwe-setselect": "lu77XG_dshwe-setselect",
			"dshwe-share-btn": "lu77XG_dshwe-share-btn",
			"dshwe-share-btn-on": "lu77XG_dshwe-share-btn-on",
			"dshwe-size": "lu77XG_dshwe-size",
			"dshwe-slide-in": "lu77XG_dshwe-slide-in",
			"dshwe-spin": "lu77XG_dshwe-spin",
			"dshwe-star-info": "lu77XG_dshwe-star-info",
			"dshwe-star-label": "lu77XG_dshwe-star-label",
			"dshwe-star-link": "lu77XG_dshwe-star-link",
			"dshwe-star-row": "lu77XG_dshwe-star-row",
			"dshwe-star-section": "lu77XG_dshwe-star-section",
			"dshwe-switch": "lu77XG_dshwe-switch",
			"dshwe-tab": "lu77XG_dshwe-tab",
			"dshwe-tab-ind": "lu77XG_dshwe-tab-ind",
			"dshwe-tab-on": "lu77XG_dshwe-tab-on",
			"dshwe-tabbody": "lu77XG_dshwe-tabbody",
			"dshwe-tabpage": "lu77XG_dshwe-tabpage",
			"dshwe-tabs": "lu77XG_dshwe-tabs",
			"dshwe-title": "lu77XG_dshwe-title",
			"dshwe-tree": "lu77XG_dshwe-tree",
			"dshwe-tree-col": "lu77XG_dshwe-tree-col",
			"dshwe-zoom": "lu77XG_dshwe-zoom",
			"dshwe-zoom-hint": "lu77XG_dshwe-zoom-hint",
			"dshwe-zoom-img": "lu77XG_dshwe-zoom-img",
			"dshwe-zoom-imgwrap": "lu77XG_dshwe-zoom-imgwrap",
			"dshwe-zoom-svg": "lu77XG_dshwe-zoom-svg",
			"mermaid": "lu77XG_mermaid"
		};
		// src/client/styles.ts
		const C = (k) => _dsh_css_panel_module_css_default[k] ?? k;
		// src/client/SettingsView.tsx
		function SwitchRow(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-setrow"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-setinfo"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setlabel"),
						children: props.label
					}), props.caption ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setcap"),
						children: props.caption
					}) : null]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					role: "switch",
					"aria-checked": props.checked,
					className: C("dshwe-switch"),
					onClick: () => props.onChange(!props.checked),
					"aria-label": props.label
				})]
			});
		}
		function SelectRow(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-setrow"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-setinfo"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setlabel"),
						children: props.label
					}), props.caption ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setcap"),
						children: props.caption
					}) : null]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
					className: C("dshwe-setselect"),
					value: props.value,
					onChange: (e) => props.onChange(e.target.value),
					children: props.options.map((o) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: o.value,
						children: o.label
					}, o.value))
				})]
			});
		}
		function SettingsView(props) {
			const c = useCfg();
			const setCfg = props.onChange ?? ((patch) => {
				setCfg$1(patch);
			});
			const resetCfg = props.onReset ?? (() => {
				resetCfg$1();
			});
			const refOpts = [{
				value: "relative",
				label: tr("settings.refStyle.rel")
			}, {
				value: "absolute",
				label: tr("settings.refStyle.abs")
			}];
			const version$1 = version ?? "?";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-set"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-star-section"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: C("dshwe-star-row"),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: C("dshwe-star-info"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: C("dshwe-star-label"),
									children: tr("star.ask")
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
								className: C("dshwe-star-link"),
								href: "https://github.com/doubleelec/dsh-file-pop",
								target: "_blank",
								rel: "noreferrer",
								children: tr("star.cta")
							})]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setsec"),
						children: tr("settings.general")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						label: tr("settings.hideNoise"),
						caption: tr("settings.hideNoise.desc"),
						checked: c.hideNoise,
						onChange: (v) => setCfg({ hideNoise: v })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						label: tr("settings.showSize"),
						checked: c.showSize,
						onChange: (v) => setCfg({ showSize: v })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectRow, {
						label: tr("settings.refStyle"),
						value: c.refStyle,
						options: refOpts,
						onChange: (v) => setCfg({ refStyle: v })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setsec"),
						children: tr("settings.open")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						label: tr("settings.takeover"),
						caption: tr("settings.takeover.desc"),
						checked: c.takeover,
						onChange: (v) => setCfg({ takeover: v })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						label: tr("settings.autoRefresh"),
						caption: tr("settings.autoRefresh.desc"),
						checked: c.autoRefresh,
						onChange: (v) => setCfg({ autoRefresh: v })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setfoot"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: resetCfg,
							children: tr("settings.restore")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setnote"),
						children: tr("settings.note")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-setnote"),
						children: tr("settings.version", { ver: version$1 })
					})
				]
			});
		}
		// src/client/DockBridge.tsx
		/** 光标插入,被拒回 false(调用方再退化追加) */
		function insertAtCaret(actions, text) {
			try {
				if (typeof actions.captureInsertion !== "function" || typeof actions.insertText !== "function") return false;
				const span = actions.captureInsertion();
				if (span === void 0 || span === null) return false;
				return actions.insertText(text, span) === true;
			} catch {
				return false;
			}
		}
		function DockBridge(props) {
			const input = props.useInput ? props.useInput((s) => s) : void 0;
			const actions = props.inputActions;
			const draftRef = (0, react.useRef)(input?.draft ?? "");
			draftRef.current = input?.draft ?? "";
			(0, react.useEffect)(() => {
				if (!actions) return;
				setBridge$1({ insert(text) {
					if (insertAtCaret(actions, text)) return;
					if (typeof actions.setDraft !== "function") return;
					const draft = draftRef.current;
					const sep = draft === "" || draft.endsWith("\n") ? "" : "\n";
					actions.setDraft(draft + sep + text);
				} });
			}, [actions]);
			return null;
		}
		// src/client/hostApi.ts
		/** 与 Host 的 JSON RPC(fetch 版 host.call)。 */
		async function api(method, payload) {
			return (await fetch(`/dsh-we/api/${method}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(payload)
			})).json();
		}
		// src/client/icons.tsx
		const FOLDER_D = "M1.5 2.5A1.5 1.5 0 0 1 3 1h3.2l1.6 2H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5v-9z";
		const DOC_BODY = "M4.3 1.7h5.3l2.7 2.7v8.9a1 1 0 0 1-1 1H4.3a1 1 0 0 1-1-1V2.7a1 1 0 0 1 1-1z";
		const DOC_FOLD = "M9.6 1.7L12.3 4.4H9.6z";
		const GEAR_D = "M8 9.9a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8zM8 4.3V2.9M8 13.1v-1.4M4.3 8H2.9M13.1 8h-1.4M5.2 5.2L4.1 4.1M11.9 11.9l-1.1-1.1M5.2 10.8L4.1 11.9M11.9 4.1l-1.1 1.1";
		const GLYPHS = {
			code: "M6.4 6.1L4.9 8l1.5 1.9M9.6 6.1l1.5 1.9L9.6 9.9",
			image: "M3.6 12.4l2.7-2.7 1.8 1.8 1.5-1.5 2.8 2.4M5.4 6.4a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2z",
			markdown: "M5.1 11.2l1.9-2.9 1.9 2.9M5.1 8.4h3.8",
			config: "M3.2 5.6h3.6M9 5.6h3.8M3.2 10.4h3.6M9 10.4h3.8M7.4 3.8v3.6M7.4 8.6v3.6",
			css: "M6.2 4.4v7.2M9.8 4.4v7.2M4.9 6.9h6.2M4.9 9.1h6.2",
			shell: "M3.6 5.4l2.4 2.6L3.6 10.6M8.1 10.6h4.3",
			plain: ""
		};
		const FILE_META = {
			ts: ["#3178c6", "code"],
			tsx: ["#3178c6", "code"],
			mts: ["#3178c6", "code"],
			cts: ["#3178c6", "code"],
			js: ["#d4a72c", "code"],
			jsx: ["#d4a72c", "code"],
			mjs: ["#d4a72c", "code"],
			cjs: ["#d4a72c", "code"],
			py: ["#3572a5", "code"],
			pyi: ["#3572a5", "code"],
			rs: ["#e0a15e", "code"],
			go: ["#00add8", "code"],
			java: ["#b07219", "code"],
			rb: ["#cc342d", "code"],
			php: ["#777bb4", "code"],
			swift: ["#f05138", "code"],
			kt: ["#7f52ff", "code"],
			sh: ["#4c9a4a", "shell"],
			bash: ["#4c9a4a", "shell"],
			zsh: ["#4c9a4a", "shell"],
			json: ["#c9a227", "config"],
			yml: ["#5b7c99", "config"],
			yaml: ["#5b7c99", "config"],
			toml: ["#5b7c99", "config"],
			ini: ["#5b7c99", "config"],
			env: ["#5b7c99", "config"],
			cfg: ["#5b7c99", "config"],
			conf: ["#5b7c99", "config"],
			md: ["#4f8ac9", "markdown"],
			mdx: ["#4f8ac9", "markdown"],
			txt: ["#8a919c", "plain"],
			rst: ["#4f8ac9", "markdown"],
			css: ["#2965f1", "css"],
			scss: ["#c6538c", "css"],
			less: ["#1d70b8", "css"],
			html: ["#e34c26", "code"],
			htm: ["#e34c26", "code"],
			xml: ["#e34c26", "code"],
			svg: ["#5a67d8", "image"],
			png: ["#5a67d8", "image"],
			jpg: ["#5a67d8", "image"],
			jpeg: ["#5a67d8", "image"],
			gif: ["#5a67d8", "image"],
			webp: ["#5a67d8", "image"],
			ico: ["#5a67d8", "image"],
			avif: ["#5a67d8", "image"],
			sql: ["#c98a1b", "config"]
		};
		const DEFAULT_META = ["#8a919c", "plain"];
		function FolderSvg({ open }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: 16,
				height: 16,
				className: C("dshwe-ico dshwe-folder-svg"),
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: FOLDER_D,
					fill: open ? "#e8c47c" : "#dcb67a"
				})
			});
		}
		function FileSvg({ color, glyph }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: 16,
				height: 16,
				className: C("dshwe-ico"),
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						d: DOC_BODY,
						fill: color
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						d: DOC_FOLD,
						fill: "rgba(255,255,255,.92)"
					}),
					glyph !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						d: glyph,
						fill: "none",
						stroke: "#fff",
						strokeWidth: 1.5,
						strokeLinecap: "round",
						strokeLinejoin: "round"
					}) : null
				]
			});
		}
		function ChevronSvg({ open }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: 14,
				height: 14,
				className: C("dshwe-chev") + (open ? ` ${C("dshwe-chev-on")}` : ""),
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: "M6 4l4 4-4 4",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 1.5,
					strokeLinecap: "round",
					strokeLinejoin: "round"
				})
			});
		}
		function TabFolderSvg() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: 13,
				height: 13,
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: FOLDER_D,
					fill: "currentColor"
				})
			});
		}
		function GearSvg() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: 13,
				height: 13,
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: GEAR_D,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 1.3,
					strokeLinecap: "round",
					strokeLinejoin: "round"
				})
			});
		}
		function iconFor(entry, open) {
			if (entry.type === "directory") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FolderSvg, { open });
			const meta = FILE_META[extOf(entry.name)] ?? DEFAULT_META;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileSvg, {
				color: meta[0],
				glyph: GLYPHS[meta[1]] ?? ""
			});
		}
		// src/client/HeaderAction.tsx
		/** 胶囊文案:当前 Git 分支(有仓库显示「当前分支：xxx」,无仓库回退原标题)。 */
		function useGitBranchLabel() {
			const cwd = useActiveCwd$1();
			const [branch, setBranch] = (0, react.useState)(null);
			const [detached, setDetached] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				let cancelled = false;
				const poll = async () => {
					if (!cwd) {
						setBranch(null);
						setDetached(null);
						return;
					}
					try {
						const res = await api("branch", { root: cwd });
						if (cancelled) return;
						if (res.ok) {
							setBranch(res.branch ?? null);
							setDetached(res.detachedSha ?? null);
						} else {
							setBranch(null);
							setDetached(null);
						}
					} catch {
						if (!cancelled) {
							setBranch(null);
							setDetached(null);
						}
					}
				};
				poll();
				const timer = window.setInterval(() => {
					poll();
				}, 3e3);
				return () => {
					cancelled = true;
					window.clearInterval(timer);
				};
			}, [cwd]);
			if (branch) return tr("drawer.branch", { name: branch });
			if (detached) return tr("drawer.branchDetached", { sha: detached });
			return tr("drawer.label");
		}
		function HeaderAction() {
			const on = useOpen();
			const label = useGitBranchLabel();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				"data-dshwe-toggle": "",
				className: C("dshwe-hicon") + (on ? ` ${C("dshwe-hicon-on")}` : ""),
				onClick: () => setOpen$1(!getOpen()),
				title: tr("drawer.tip"),
				"aria-label": tr("drawer.open"),
				"aria-expanded": on,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
					viewBox: "0 0 16 16",
					width: 13,
					height: 13,
					"aria-hidden": "true",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						d: FOLDER_D,
						fill: "currentColor"
					})
				})]
			});
		}
		// src/client/previewState.ts
		/**
		* 预览恢复状态(模块级内存,Panel 卸载后仍保留)。
		*
		* 按会话分桶(0.13.13):每个会话独立记 Tab + 预览文件(root/rel/name/size)
		* + 浏览位置(展开的目录 rel 列表、文件树滚动、预览滚动、搜索词,0.13.14),
		* 会话 id 未知时以根目录字符串为 key 的单例桶兜底(resume 场景).
		* 同一会话切走再切回恢复其预览与浏览位置;切到没有记忆的会话默认落在
		* 文件夹页,不再把上一个会话的页签状态带过去显空预览。
		* 只记 Tab + 预览文件 + 浏览位置 + MD/HTML 渲染/源码视图(全局展示偏好);
		* mermaid 渲染态不记——MermaidBlock 每次挂载都从 idle 开始。
		*/
		const buckets = /* @__PURE__ */ new Map();
		let savedMdView = "rendered";
		let savedHtmlView = "rendered";
		/** key 归一:空会话 id 返回 null(无桶)。避免未知会话共用根目录桶导致
		*  预览状态跨会话 carry-over:未知会话不落桶,读取给默认值、写入为空操作。 */
		function bucketKey(sessionId, root) {
			if (typeof sessionId !== "string" || sessionId === "") return null;
			return `s:${sessionId}`;
		}
		function bucket(sessionId, root) {
			const key = bucketKey(sessionId, root);
			if (key === null) return null;
			let b = buckets.get(key);
			if (!b) {
				b = {
					tab: "files",
					preview: null,
					browse: {
						expanded: [],
						treeScrollTop: 0,
						previewScrollTop: 0,
						filter: ""
					}
				};
				buckets.set(key, b);
			}
			return b;
		}
		/** 取该会话记忆的页签(无记忆/未知会话返回 null 或 'files'——切会话没命中就是文件夹页)。 */
		function getSavedTab(sessionId, root) {
			const b = bucket(sessionId, root);
			return b ? b.tab : null;
		}
		function savePreviewTab(sessionId, root, t) {
			const b = bucket(sessionId, root);
			if (b) b.tab = t;
		}
		function getSavedPreview(sessionId, root) {
			const b = bucket(sessionId, root);
			return b ? b.preview : null;
		}
		function savePreviewRef(sessionId, root, rel, name, size) {
			const b = bucket(sessionId, root);
			if (b) b.preview = {
				root,
				rel,
				name,
				size
			};
		}
		/** 浏览位置:取/存整份(存时深拷贝展开列表,防外部 mutate 串扰桶)。 */
		function getSavedBrowse(sessionId, root) {
			const b = bucket(sessionId, root);
			if (!b) return {
				expanded: [],
				treeScrollTop: 0,
				previewScrollTop: 0,
				filter: ""
			};
			const bb = b.browse;
			return {
				expanded: [...bb.expanded],
				treeScrollTop: bb.treeScrollTop,
				previewScrollTop: bb.previewScrollTop,
				filter: bb.filter
			};
		}
		function saveBrowse(sessionId, root, s) {
			const b = bucket(sessionId, root);
			if (b) b.browse = {
				expanded: [...s.expanded],
				treeScrollTop: s.treeScrollTop,
				previewScrollTop: s.previewScrollTop,
				filter: s.filter
			};
		}
		function getSavedMdView() {
			return savedMdView;
		}
		function saveMdView(v) {
			savedMdView = v;
		}
		function getSavedHtmlView() {
			return savedHtmlView;
		}
		function saveHtmlView(v) {
			savedHtmlView = v;
		}
		/**
		* 可恢复预览(按自身根恢复):
		* - 无保存 / saved.root 为空 → 不恢复(空根读不到文件);
		* - saved.root 为根 '/' 本身(合法根,归一后为空串形态)→ 恢复;
		* - saved.root 与当前文件树根归一相等 → 恢复(工作区内);
		* - saved.root 非空但与当前树根不同 → 恢复(工作区外文件,读用 saved.root,
		*   回「文件」切回工作区后重挂载仍能找回,B 条不丢失)。
		* 判定:任一非空 saved.root 都可恢复;归一相等与否只决定读路径用 saved.root
		* 还是当前根(读恒用 saved.root,见调用方)。'/' 经 normRoot 变空串,故单列合法。
		*/
		function shouldRestorePreview(saved, root) {
			if (saved === null || saved.root === "") return false;
			if (root === null || root === "") return true;
			if (saved.root === "/") return true;
			return sameRootPath(saved.root, root) || normRoot(saved.root) !== "";
		}
		const openListeners = /* @__PURE__ */ new Set();
		let latestOpenRequest = null;
		let openSeq = 0;
		function requestPreviewOpen(root, rel, name, sessionId = null) {
			const req = {
				sessionId,
				root,
				rel,
				name,
				seq: ++openSeq
			};
			latestOpenRequest = req;
			openListeners.forEach((fn) => {
				try {
					fn(req);
				} catch {}
			});
		}
		function getLatestPreviewOpenRequest() {
			return latestOpenRequest;
		}
		/** 归属判断:未知会话(null)的请求沿用旧行为对任意 Panel 开放;已知则须同会话。 */
		function previewOpenRequestForSession(req, sessionId) {
			if (req === null) return false;
			return req.sessionId === null || req.sessionId === sessionId;
		}
		/** 请求已被所属会话消费:作废,避免 Panel 卸载重挂后再次执行(seq 只用于防止误清后到的新请求)。 */
		function clearPreviewOpenRequest(seq) {
			if (seq === void 0 || latestOpenRequest?.seq === seq) latestOpenRequest = null;
		}
		function subscribePreviewOpen(fn) {
			openListeners.add(fn);
			return () => {
				openListeners.delete(fn);
			};
		}
		// src/client/reviewDiff.tsx
		function DiffHunks(props) {
			const { diff, split, wrap, cls: C } = props;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: diff.hunks.map((h, hi) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-diff-hunk"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-diff-hunkhead"),
					children: [
						"@@ -",
						h.oldStart,
						",",
						h.oldLines,
						" +",
						h.newStart,
						",",
						h.newLines,
						" @@"
					]
				}), split ? splitDiffRows(h).map((r, ri) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-diff-splitrow"),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-no"),
							children: r.left?.no ?? ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-cell") + (r.left?.kind === "del" ? ` ${C("dshwe-diff-del")}` : ""),
							children: r.left?.text ?? ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-no"),
							children: r.right?.no ?? ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-cell") + (r.right?.kind === "add" ? ` ${C("dshwe-diff-add")}` : ""),
							children: r.right?.text ?? ""
						})
					]
				}, ri)) : diffRows(h).map((r, ri) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-diff-row") + (r.kind === "add" ? ` ${C("dshwe-diff-add")}` : r.kind === "del" ? ` ${C("dshwe-diff-del")}` : ""),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-no"),
							children: r.oldNo ?? ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-no"),
							children: r.newNo ?? ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-sign"),
							children: r.kind === "add" ? "+" : r.kind === "del" ? "-" : " "
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-diff-text") + (wrap ? ` ${C("dshwe-diff-wrap")}` : ""),
							children: r.text
						})
					]
				}, ri))]
			}, hi)) });
		}
		// src/client/takeover.ts
		const FILE_TAB_ID = "@doubleelec/dsh-file-pop";
		const REVIEW_TAB_ID = "@doubleelec/dsh-file-pop/changes-review";
		const FILE_FALLBACK_KIND = "dshwe-file";
		const REVIEW_FALLBACK_KIND = "dshwe-changes-review";
		const WHOLE_MAX = 524288;
		let sidebarRightSvc = null;
		function setSidebarRightSvc(svc) {
			sidebarRightSvc = svc;
		}
		function getSidebarRightSvc() {
			return sidebarRightSvc;
		}
		/**
		* 判断一个右栏标签是不是本插件的:按 tab 身份(providerId/ownerId 为插件 id),
		* 不再按 kind 等值——接管标签的 kind 可能是插件私有 kind(dshwe-file /
		* dshwe-changes-review)或与内置同名(text),按 kind 判断会把内置标签也误认
		* 成自己的,导致持续隐藏侧栏整列、展开按钮一并消失。
		*/
		function isOwnTab(tab) {
			if (!tab) return false;
			if (tab.providerId === "@doubleelec/dsh-file-pop" || tab.ownerId === "@doubleelec/dsh-file-pop") return true;
			if (tab.providerId === "@doubleelec/dsh-file-pop/changes-review" || tab.ownerId === "@doubleelec/dsh-file-pop/changes-review") return true;
			return false;
		}
		/** 转交后关掉右侧栏本标签;正文在布局阶段(绘制前)调用时标签尚未进 layout、closeIn 会落空,故下一帧再试一次;关闭后恢复整列可见性。 */
		const closeTabAfterHandoff = (close) => {
			close?.();
			window.setTimeout(() => {
				close?.();
				showSidebarColumn();
			}, 320);
		};
		/** 若右侧栏还展开着则收起整列(用户诉求:进小窗时右侧栏别打开)。 */
		const collapseSidebarIfExpanded = () => {
			try {
				if (sidebarRightSvc?.isExpanded?.() === true) sidebarRightSvc.toggleExpanded?.();
			} catch {}
		};
		const hideSidebarColumn = () => {
			document.documentElement.classList.add("dshwe-takeover-hide-sidebar");
		};
		const showSidebarColumn = () => {
			document.documentElement.classList.remove("dshwe-takeover-hide-sidebar");
		};
		/**
		* 地址 → {root, rel} 或拒绝原因。同时认 session / absolute 两种文件地址:
		* - 工作区内:root = 会话 cwd,rel = 相对部分;
		* - 工作区外(含 ../ 出圈):归一化绝对路径后拆「父目录 + 文件名」转交弹窗
		*   (root = 父目录,rel = 文件名),不再直接返回 outside 落回内置侧栏。
		*/
		function resolveTakeoverTarget(address, sessionId, cwdFor) {
			const parsed = parseSessionFileAddress(address);
			const absolute = parsed === void 0 ? parseAbsoluteFileAddress(address) : void 0;
			if (!parsed && !absolute) return { error: "invalid" };
			const p = (parsed ? parsed.path : absolute.path).replace(/\\/g, "/");
			if (p === "") return { error: "dir" };
			const cwd = parsed ? cwdFor(parsed.sessionId) ?? (parsed.sessionId === sessionId ? getActiveCwd() : null) : (sessionId ? cwdFor(sessionId) : null) ?? getActiveCwd() ?? null;
			if (isAbsoluteFsPath(p)) {
				const abs = normalizeAbsPath(p);
				if (cwd) {
					const rel = relFromAbs(cwd, abs);
					if (rel !== void 0) {
						if (rel === "") return { error: "dir" };
						return {
							root: cwd,
							rel
						};
					}
				}
				const { dir, base } = splitAbsDirBase(abs);
				if (base === "") return { error: "dir" };
				return {
					root: dir,
					rel: base
				};
			}
			if (!cwd) return { error: "noroot" };
			const abs = normalizeAbsPath(p, cwd);
			const rel = relFromAbs(cwd, abs);
			if (rel !== void 0) {
				if (rel === "") return { error: "dir" };
				return {
					root: cwd,
					rel
				};
			}
			const { dir, base } = splitAbsDirBase(abs);
			if (base === "") return { error: "dir" };
			return {
				root: dir,
				rel: base
			};
		}
		// src/client/ReviewTabBody.tsx
		/** 拉宿主 changes-review 的摘要/对比(与宿主 HostReadStore 同款:按 URL fetch 一次,失败态可重试)。 */
		async function fetchChangesJson(url) {
			const res = await fetch(url);
			if (!res.ok) return null;
			return res.json();
		}
		/** changes-review 正文:文件切换 + 统一/双列对比 + 打开文件本身(走本插件 file tab)。 */
		function ReviewTabBody(props) {
			const { coords, sessionId, tabActions, revision } = props;
			const activeSessionId = sessionId ?? coords.sessionId;
			const [st, setSt] = (0, react.useState)({
				summary: null,
				summaryErr: null,
				index: 0,
				split: true,
				wrap: false,
				diff: null,
				diffErr: null,
				loading: true
			});
			const navIndex = typeof props.navParams?.index === "number" && Number.isSafeInteger(props.navParams.index) && props.navParams.index >= 0 ? props.navParams.index : void 0;
			const stRef = (0, react.useRef)(st);
			stRef.current = st;
			const loadedRef = (0, react.useRef)("");
			const loadSeq = (0, react.useCallback)((seq, index, force = false) => {
				const key = `${coords.sessionId}/${seq}/${index}`;
				if (!force && loadedRef.current === key) return;
				loadedRef.current = key;
				setSt((prev) => ({
					...prev,
					loading: true,
					diffErr: null,
					index
				}));
				(async () => {
					try {
						const sumRaw = await fetchChangesJson(changesSummaryUrl(coords.sessionId, seq));
						if (!isChangesSummaryLike(sumRaw)) {
							setSt((prev) => ({
								...prev,
								loading: false,
								summaryErr: "missing"
							}));
							return;
						}
						const summary = sumRaw;
						const cur = stRef.current;
						const nextIndex = summary.files[cur.index] !== void 0 ? cur.index : 0;
						const diffRaw = await fetchChangesJson(changesDiffUrl(coords.sessionId, seq, nextIndex));
						if (!isChangesDiffLike(diffRaw)) {
							setSt((prev) => ({
								...prev,
								loading: false,
								summary,
								summaryErr: null,
								index: nextIndex,
								diffErr: "missing"
							}));
							return;
						}
						setSt((prev) => ({
							...prev,
							loading: false,
							summary,
							summaryErr: null,
							index: nextIndex,
							diff: diffRaw,
							diffErr: null
						}));
					} catch (err) {
						setSt((prev) => ({
							...prev,
							loading: false,
							summaryErr: String(err?.message ?? err)
						}));
					}
				})();
			}, [coords.sessionId]);
			(0, react.useEffect)(() => {
				const want = navIndex ?? stRef.current.index;
				loadSeq(coords.seq, want);
			}, [
				loadSeq,
				coords.seq,
				navIndex,
				revision
			]);
			(0, react.useEffect)(() => {
				if (!tabActions?.bindCommands) return;
				return tabActions.bindCommands({ refresh: () => {
					loadSeq(coords.seq, stRef.current.index, true);
				} });
			}, [
				tabActions,
				loadSeq,
				coords.seq
			]);
			const summary = st.summary;
			const files = summary?.files ?? [];
			const file = files[st.index];
			const handedOffRef = (0, react.useRef)("");
			const willHandOff = summary !== null && (navIndex !== void 0 || files.length === 1);
			(0, react.useLayoutEffect)(() => {
				if (summary === null) return;
				if (navIndex === void 0 && files.length !== 1) return;
				const target = navIndex !== void 0 ? files[navIndex] : files[0];
				if (target === void 0 || target.binary === true || target.oversized === true) return;
				const handoffKey = `${coords.sessionId}/${coords.seq}/${navIndex ?? "single"}`;
				if (handedOffRef.current === handoffKey) return;
				const cwd = getSessionCwd$1(activeSessionId) ?? void 0;
				const rel = changedFileRelLocal(cwd, target.path);
				if (!cwd || rel === void 0) return;
				handedOffRef.current = handoffKey;
				hideSidebarColumn();
				requestPreviewOpen(cwd, rel, basename(target.path), activeSessionId);
				setOpen$1(true);
				closeTabAfterHandoff(tabActions?.close);
				collapseSidebarIfExpanded();
			}, [
				summary,
				navIndex,
				files,
				coords.sessionId,
				coords.seq,
				activeSessionId,
				tabActions
			]);
			const counts = (f) => f.binary === true ? tr("review.binary") : f.oversized === true ? tr("review.oversized") : `${tr("review.added", { n: f.added })} ${tr("review.deletedLines", { n: f.deleted })}`;
			if (willHandOff) return null;
			const body = (() => {
				if (st.loading && summary === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("review.loading")]
				});
				if (summary === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note dshwe-note-err"),
					children: st.summaryErr === "missing" ? tr("review.missing") : tr("review.loadFail") + (st.summaryErr ?? "")
				});
				if (file === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("review.missing")
				});
				if (file.binary === true) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("review.binary")
				});
				if (file.oversized === true) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("review.oversized")
				});
				if (st.loading) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("review.loading")]
				});
				if (st.diffErr !== null || st.diff === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-diff"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-note dshwe-note-err"),
						children: [tr("review.loadFail"), st.diffErr ?? ""]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: C("dshwe-prevbtn"),
						onClick: () => loadSeq(coords.seq, st.index, true),
						children: tr("review.retry")
					})]
				});
				const diff = st.diff;
				if (diff.kind !== "text") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: diff.kind === "binary" ? tr("review.binary") : tr("review.oversized")
				});
				const textDiff = diff;
				const note = !textDiff.before ? tr("review.created") : !textDiff.after ? tr("review.deleted") : textDiff.hunks.length === 0 ? tr("review.unchanged") : "";
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-diff"),
					children: [note !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-note"),
						children: note
					}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DiffHunks, {
						diff: textDiff,
						split: st.split,
						wrap: st.wrap,
						cls: C
					})]
				});
			})();
			const openFileItself = () => {
				if (file === void 0) return;
				const cwd = getSessionCwd$1(activeSessionId) ?? void 0;
				const rel = changedFileRelLocal(cwd, file.path);
				if (cwd && rel !== void 0) {
					hideSidebarColumn();
					requestPreviewOpen(cwd, rel, basename(file.path), activeSessionId);
					setOpen$1(true);
					closeTabAfterHandoff(tabActions?.close);
					collapseSidebarIfExpanded();
					return;
				}
				const addr = sessionFileAddressLocal(activeSessionId, cwd, file.path);
				if (tabActions?.openResource) tabActions.openResource(addr);
				else console.warn("[dsh-file-pop] review openFile: no tabActions.openResource");
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-tabpage"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-preview-head"),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: C("dshwe-preview-name"),
							title: file !== void 0 && getSessionCwd$1(activeSessionId) ? `${getSessionCwd$1(activeSessionId).replace(/\/+$/, "")}/${changedFileRelLocal(getSessionCwd$1(activeSessionId) ?? void 0, file.path) ?? file.path}` : void 0,
							children: file !== void 0 ? changedFileRelLocal(getSessionCwd$1(activeSessionId) ?? void 0, file.path) ?? file.display : tr("review.title", { turn: coords.turn })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: C("dshwe-preview-meta"),
							children: file !== void 0 ? counts(file) : ""
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							disabled: files.length === 0 || st.index <= 0,
							onClick: () => loadSeq(coords.seq, Math.max(0, st.index - 1)),
							title: tr("review.previous"),
							"aria-label": tr("review.previous"),
							children: "‹"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							disabled: files.length === 0 || st.index >= files.length - 1,
							onClick: () => loadSeq(coords.seq, Math.min(files.length - 1, st.index + 1)),
							title: tr("review.next"),
							"aria-label": tr("review.next"),
							children: "›"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
							className: C("dshwe-review-select"),
							value: String(st.index),
							disabled: files.length === 0,
							"aria-label": tr("review.selectFile"),
							title: tr("review.switchFile"),
							onChange: (e) => loadSeq(coords.seq, Number(e.target.value)),
							children: files.map((f, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: String(i),
								children: f.display
							}, i))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							"aria-pressed": st.split,
							title: st.split ? tr("review.unified") : tr("review.split"),
							"aria-label": st.split ? tr("review.unified") : tr("review.split"),
							onClick: () => setSt((prev) => ({
								...prev,
								split: !prev.split
							})),
							children: st.split ? tr("review.unified") : tr("review.split")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							"aria-pressed": st.wrap,
							title: st.wrap ? tr("review.nowrap") : tr("review.wrap"),
							"aria-label": st.wrap ? tr("review.nowrap") : tr("review.wrap"),
							onClick: () => setSt((prev) => ({
								...prev,
								wrap: !prev.wrap
							})),
							children: st.wrap ? tr("review.nowrap") : tr("review.wrap")
						}),
						file !== void 0 && file.binary !== true && file.oversized !== true ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: openFileItself,
							title: tr("review.openFileAria", { name: file.display }),
							"aria-label": tr("review.openFileAria", { name: file.display }),
							children: tr("review.openFile")
						}) : null,
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-note"),
							children: tr("review.directHint")
						})
					]
				}), body]
			});
		}
		// src/client/html.ts
		/**
		* 简单 HTML 预览判定(浏览器端,无 DOM / 无副作用)。
		*
		* 渲染走 `<iframe sandbox="" srcDoc>`:
		* sandbox 为空即禁用脚本/同源/表单/顶层跳转,原样 HTML 只做静态展示,
		* 因此无需清洗器、无需额外依赖;无网/CSP 拦截时顶多空白,不影响源码视图。
		*/
		const HTML_EXTS = /* @__PURE__ */ new Set([
			"html",
			"htm",
			"xhtml"
		]);
		/** 是否 HTML 文件(按扩展名,大小写不敏感)。 */
		function isHtmlFile(name) {
			const i = name.lastIndexOf(".");
			if (i <= 0) return false;
			return HTML_EXTS.has(name.slice(i + 1).toLowerCase());
		}
		// src/client/markdown.ts
		const INLINE_RULES = [
			{
				re: /(`[^`\n]+`)/,
				kind: "code"
			},
			{
				re: /(\*\*[^*\n]+\*\*|__[^_\n]+__)/,
				kind: "b"
			},
			{
				re: /(\*[^*\n]+\*|_[^_\n]+_)/,
				kind: "i"
			},
			{
				re: /(~~[^~\n]+~~)/,
				kind: "s"
			},
			{
				re: /(!\[[^\]\n]*\]\([^)\n]+\))/,
				kind: "img"
			},
			{
				re: /(\[[^\]\n]+\]\([^)\n]+\))/,
				kind: "link"
			}
		];
		/** 解析行内格式,返回 inline 节点数组。 */
		function parseInline(src) {
			const out = [];
			let rest = src;
			while (rest !== "") {
				let earliest = null;
				for (const rule of INLINE_RULES) {
					const m = rule.re.exec(rest);
					if (!m || m.index == null) continue;
					if (earliest === null || m.index < earliest.idx) earliest = {
						idx: m.index,
						len: m[0].length,
						kind: rule.kind,
						inner: m[0]
					};
				}
				if (earliest === null) {
					out.push({
						t: "text",
						text: rest
					});
					break;
				}
				if (earliest.idx > 0) out.push({
					t: "text",
					text: rest.slice(0, earliest.idx)
				});
				const inner = earliest.inner;
				if (earliest.kind === "code") out.push({
					t: "code",
					text: inner.slice(1, -1)
				});
				else if (earliest.kind === "img") {
					const m = /^!\[([^\]\n]*)\]\(([^)\n]+)\)$/.exec(inner);
					out.push(m ? {
						t: "img",
						src: m[2].trim(),
						alt: m[1]
					} : {
						t: "text",
						text: inner
					});
				} else if (earliest.kind === "link") {
					const m = /^\[([^\]\n]+)\]\(([^)\n]+)\)$/.exec(inner);
					out.push(m ? {
						t: "link",
						text: `${m[1]} (${m[2]})`
					} : {
						t: "text",
						text: inner
					});
				} else {
					const strip = earliest.kind === "s" ? 2 : earliest.kind === "b" && inner.startsWith("**") ? 2 : earliest.kind === "b" ? 2 : 1;
					const kids = parseInline(inner.slice(strip, inner.length - strip));
					out.push(earliest.kind === "b" ? {
						t: "b",
						children: kids
					} : earliest.kind === "i" ? {
						t: "i",
						children: kids
					} : {
						t: "s",
						children: kids
					});
				}
				rest = rest.slice(earliest.idx + earliest.len);
			}
			return out;
		}
		function isTableDelim(line) {
			const cells = line.trim().replace(/^\||\|$/g, "").split("|");
			return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c.trim()));
		}
		function splitRow(line) {
			return line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
		}
		/** 解析整篇 Markdown 为块节点数组。 */
		function parseMarkdown(src) {
			const lines = src.replace(/\r\n?/g, "\n").split("\n");
			const blocks = [];
			let i = 0;
			const pushPara = (buf) => {
				if (buf.join("\n").trim() !== "") blocks.push({
					t: "p",
					inline: parseInline(buf.join("\n"))
				});
			};
			let para = [];
			while (i < lines.length) {
				const line = lines[i];
				const fence = /^(`{3,}|~{3,})\s*([\w+-]*)\s*$/.exec(line);
				if (fence) {
					pushPara(para);
					para = [];
					const tick = fence[1][0];
					const lang = fence[2] ?? "";
					const buf = [];
					i++;
					while (i < lines.length && !new RegExp(`^${tick}{3,}\\s*$`).test(lines[i])) {
						buf.push(lines[i]);
						i++;
					}
					i++;
					blocks.push({
						t: "code",
						lang,
						text: buf.join("\n")
					});
					continue;
				}
				if (/^\s*<svg[\s>]/i.test(line)) {
					pushPara(para);
					para = [];
					const buf = [line];
					i++;
					if (!/<\/svg\s*>/i.test(line)) while (i < lines.length) {
						buf.push(lines[i]);
						const done = /<\/svg\s*>/i.test(lines[i]);
						i++;
						if (done) break;
					}
					blocks.push({
						t: "svg",
						text: buf.join("\n")
					});
					continue;
				}
				if (/^( {4}|\t)\S/.test(line)) {
					pushPara(para);
					para = [];
					const buf = [];
					while (i < lines.length && (/^( {4}|\t)/.test(lines[i]) || lines[i].trim() === "")) {
						buf.push(lines[i].replace(/^( {4}|\t)/, ""));
						i++;
					}
					while (buf.length > 0 && buf[buf.length - 1].trim() === "") buf.pop();
					blocks.push({
						t: "code",
						lang: "",
						text: buf.join("\n")
					});
					continue;
				}
				const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
				if (h) {
					pushPara(para);
					para = [];
					blocks.push({
						t: "h",
						level: Math.min(6, h[1].length),
						inline: parseInline(h[2])
					});
					i++;
					continue;
				}
				if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
					pushPara(para);
					para = [];
					blocks.push({ t: "hr" });
					i++;
					continue;
				}
				if (/^\s*>/.test(line)) {
					pushPara(para);
					para = [];
					const buf = [];
					while (i < lines.length && /^\s*>/.test(lines[i])) {
						buf.push(lines[i].replace(/^\s*> ?/, ""));
						i++;
					}
					blocks.push({
						t: "quote",
						children: parseMarkdown(buf.join("\n"))
					});
					continue;
				}
				if (line.includes("|") && i + 1 < lines.length && isTableDelim(lines[i + 1])) {
					pushPara(para);
					para = [];
					const head = splitRow(line).map((c) => parseInline(c));
					i += 2;
					const rows = [];
					while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
						rows.push(splitRow(lines[i]).map((c) => parseInline(c)));
						i++;
					}
					blocks.push({
						t: "table",
						head,
						rows
					});
					continue;
				}
				const ulm = /^\s*([*+-])\s+(.*)$/.exec(line);
				const olm = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
				const taskm = /^\s*[*+-]\s+\[([ xX])\]\s+(.*)$/.exec(line);
				if (taskm || ulm || olm) {
					pushPara(para);
					para = [];
					if (taskm || ulm && /^\s*[*+-]\s+\[[ xX]\]\s+/.test(line)) {
						const checked = [];
						const items = [];
						while (i < lines.length) {
							const tm = /^\s*[*+-]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i]);
							if (!tm) break;
							checked.push(tm[1].toLowerCase() === "x");
							items.push(parseInline(tm[2]));
							i++;
						}
						blocks.push({
							t: "task",
							checked,
							items
						});
					} else if (olm && !ulm) {
						const start = parseInt(olm[1], 10);
						const items = [];
						while (i < lines.length) {
							const om = /^\s*\d+[.)]\s+(.*)$/.exec(lines[i]);
							if (!om) break;
							items.push(parseInline(om[1]));
							i++;
						}
						blocks.push({
							t: "ol",
							start: Number.isNaN(start) ? 1 : start,
							items
						});
					} else {
						const items = [];
						while (i < lines.length) {
							const um = /^\s*[*+-]\s+(.*)$/.exec(lines[i]);
							if (!um || /^\s*[*+-]\s+\[[ xX]\]\s+/.test(lines[i])) break;
							items.push(parseInline(um[1]));
							i++;
						}
						blocks.push({
							t: "ul",
							items
						});
					}
					continue;
				}
				if (line.trim() === "") {
					pushPara(para);
					para = [];
					i++;
					continue;
				}
				para.push(line);
				i++;
			}
			pushPara(para);
			return blocks;
		}
		/** 是否 Markdown 文件(按扩展名)。 */
		function isMarkdownFile(name) {
			const i = name.lastIndexOf(".");
			if (i <= 0) return false;
			const ext = name.slice(i + 1).toLowerCase();
			return ext === "md" || ext === "mdx" || ext === "markdown" || ext === "mkd";
		}
		// src/client/ZoomOverlay.tsx
		/** 放大查看层(内嵌图片/Mermaid 共用):内容经 Portal 挂到 <body>,固定全屏居中展示,
		*  点任意处或 Esc 关闭;SVG 按原生尺寸等比放大(矢量渲染,放大不糊)。
		*  关键:本层盖在弹窗之上——pointerdown 必须在捕获阶段拦下 stopPropagation,
		*  否则 DrawerRoot 的「点外部关弹窗」(document 捕获 pointerdown)会把关放大这一下
		*  当成点外部、连弹窗一起关掉;Esc 同理要在捕获阶段拦,免得被弹窗的 Esc 关窗逻辑抢先。
		*  注意别拦 click:React 17+ 的事件委托挂在根容器上,窗口捕获阶段 stopPropagation
		*  会让本层自己的 onClick 永远收不到(0.13.8 的回归:光标是 zoom-out 但点不动)。
		*  click 不需要拦——DrawerRoot 只听 pointerdown,不听 click,放行 click 不会关弹窗。 */
		function ZoomOverlay(props) {
			const onCloseRef = (0, react.useRef)(props.onClose);
			onCloseRef.current = props.onClose;
			(0, react.useEffect)(() => {
				const onKey = (e) => {
					if (e.key !== "Escape") return;
					e.stopPropagation();
					e.stopImmediatePropagation();
					onCloseRef.current();
				};
				const onDown = (e) => {
					e.stopPropagation();
				};
				window.addEventListener("keydown", onKey, true);
				window.addEventListener("pointerdown", onDown, true);
				return () => {
					window.removeEventListener("keydown", onKey, true);
					window.removeEventListener("pointerdown", onDown, true);
				};
			}, []);
			return (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-zoom"),
				role: "dialog",
				"aria-modal": "true",
				onClick: props.onClose,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-zoom-hint"),
					children: tr("zoom.hint")
				}), props.children]
			}), document.body);
		}
		// src/client/MediaPreview.tsx
		/** 独立图片文件预览:适应容器双限显示;单击进共用放大层(ZoomOverlay,按屏宽放大
		*  ——与 md 内嵌图/Mermaid 同一套放大行为,点任意处/Esc 关闭),不再按原图自然
		*  尺寸溢出滚动;中键/ctrl+点击在新标签页打开原图(保留原能力,不与单击放大抢)。
		*  fit 态只在预览框内自适应,不离开当前页。 */
		function ZoomableImage({ src, alt }) {
			const [zoomed, setZoomed] = (0, react.useState)(false);
			const [broken, setBroken] = (0, react.useState)(false);
			if (broken) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: C("dshwe-media-imgwrap"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: alt
				})
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: C("dshwe-media-imgwrap"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
					className: C("dshwe-media-img"),
					src,
					alt,
					loading: "lazy",
					onError: () => setBroken(true),
					onClick: (e) => {
						if (e.button !== 0 || e.ctrlKey || e.metaKey) {
							e.preventDefault();
							window.open(src, "_blank", "noopener");
							return;
						}
						setZoomed(true);
					},
					onDoubleClick: () => setZoomed(true),
					title: "点击按屏宽放大 · Ctrl/中键点击在新标签页打开原图"
				})
			}), zoomed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoomOverlay, {
				onClose: () => setZoomed(false),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: C("dshwe-zoom-imgwrap"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
						className: C("dshwe-zoom-img"),
						src,
						alt
					})
				})
			}) : null] });
		}
		/** 媒体文件(图片/PDF/音/视)用浏览器原生元素渲染:字节走宿主受限路由(api/media),
		*  不引任何渲染库;非媒体返回 undefined(走文本预览)。 */
		function MediaPreview(props) {
			const mt = mediaTypeOf(props.name);
			if (mt === void 0) return null;
			const src = mediaFileUrl(props.root, props.rel);
			const [probe, setProbe] = (0, react.useState)(null);
			const onError = (e) => {
				const el = e.currentTarget;
				const code = el.error?.code;
				const msg = el.error?.message ?? "";
				const label = code === 1 ? "ABORTED" : code === 2 ? "NETWORK" : code === 3 ? "DECODE" : code === 4 ? "SRC_NOT_SUPPORTED" : "UNKNOWN";
				setProbe((prev) => `${prev ?? ""}\nmedia.error code=${code ?? "?"} (${label})${msg ? " · " + msg : ""}`);
			};
			const probeLine = probe === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: C("dshwe-note"),
				style: {
					fontFamily: "monospace",
					fontSize: 11,
					whiteSpace: "pre-wrap"
				},
				children: probe
			});
			if (mt.startsWith("image/")) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoomableImage, {
				src,
				alt: props.name
			});
			if (mt === "application/pdf") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("iframe", {
				className: C("dshwe-media-pdf"),
				src,
				title: props.name,
				onError
			}), probeLine] });
			if (mt.startsWith("audio/")) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("audio", {
				className: C("dshwe-media-av"),
				controls: true,
				preload: "metadata",
				src,
				onError
			}), probeLine] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("video", {
				className: C("dshwe-media-av"),
				controls: true,
				preload: "metadata",
				src,
				onError
			}), probeLine] });
		}
		// src/client/InlineSvgBlock.tsx
		/**
		* 裸 SVG 清洗后注入:剥 script/foreignObject、on* 事件属性、javascript: 链接,
		* 其余原样。清洗只删危险部分,不重写结构(保持原图外观);删空则回落源码文本。
		*/
		function sanitizeInlineSvg(raw) {
			let s = raw;
			s = s.replace(/<script[\s\S]*?<\/script\s*>/gi, "");
			s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "");
			s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
			s = s.replace(/\s(?:href|xlink:href)\s*=\s*("|')(?:\s*javascript:[^"']*)\1/gi, "");
			s = s.replace(/\s(?:href|xlink:href)\s*=\s*javascript:[^\s>]*/gi, "");
			return s.trim() === "" ? "" : s;
		}
		/** 裸 SVG 块:清洗后在边框内注入(与 Mermaid/图片同框风格),点图放大看全文。 */
		function InlineSvgBlock(props) {
			const [zoomed, setZoomed] = (0, react.useState)(false);
			const clean = sanitizeInlineSvg(props.text);
			if (clean === "") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				className: C("dshwe-md-pre"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: props.text })
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-md-imgblock"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-mm-svg"),
					onClick: () => setZoomed(true),
					title: tr("md.image.zoom"),
					style: { cursor: "zoom-in" },
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { dangerouslySetInnerHTML: { __html: clean } })
				}), zoomed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoomOverlay, {
					onClose: () => setZoomed(false),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: C("dshwe-zoom-svg"),
						dangerouslySetInnerHTML: { __html: clean }
					})
				}) : null]
			});
		}
		// src/client/mermaid.ts
		/**
		* Mermaid 图表懒加载(浏览器端)。
		*
		* 约束:client bundle 走 purity 门禁(非平台 @deepseek-ai/* 一律内联),
		* mermaid 体积 ~1MB+ 不能打进 lib/client.js(当前仅 119KB)。
		* 因此运行时从 CDN 懒加载,点「渲染图表」时才拉取;无网/CSP 拦截时
		* 回落显示源码,不阻塞 Markdown 预览主流程。
		*/
		const MERMAID_CDN_URLS = ["https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js", "https://unpkg.com/mermaid@10/dist/mermaid.min.js"];
		/** 是否 mermaid 代码块(大小写/首尾空格不敏感)。 */
		function isMermaidLang(lang) {
			return lang.trim().toLowerCase() === "mermaid";
		}
		let cached = null;
		function injectScript(src) {
			return new Promise((resolve, reject) => {
				const el = document.createElement("script");
				el.src = src;
				el.async = true;
				el.crossOrigin = "anonymous";
				el.onload = () => resolve();
				el.onerror = () => {
					el.remove();
					reject(/* @__PURE__ */ new Error(`load failed: ${src}`));
				};
				document.head.appendChild(el);
			});
		}
		function pickTheme() {
			try {
				return window.matchMedia("(prefers-color-scheme: light)").matches ? "default" : "dark";
			} catch {
				return "dark";
			}
		}
		/** 面板字体(与 panel.module.css .dshwe-popup 的 font 一致)。 */
		const MERMAID_FONT_FAMILY = "-apple-system, BlinkMacSystemFont, Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
		/**
		* 统一的 mermaid 初始化配置(纯函数,可单测)。
		*
		* 方块纵向偏窄的根因:离屏 `render()` 测量与面板展示不是同一字体上下文
		* (行高/字宽估算偏小,节点 rect 按矮高度绘制)。对策:
		* - fontFamily 与面板字体一致,消除测量/展示偏差;
		* - htmlLabels 开启(foreignObject 按真实 DOM 排版,不依赖估算);
		* - useMaxWidth: false(根 + flowchart/sequence 各一份,兼容读写位置不同的版本)。
		*
		* 显示策略(见 panel.module.css):CSS 默认 `max-width:100%` 等比收进容器看全貌,
		* 用户点「实际尺寸」才看自然像素.因此这里不人为放大字号/间距——
		* 撑大自然尺寸只会让适应宽度的缩放比例更小,字反而更小。
		*/
		function buildMermaidInitConfig(theme) {
			return {
				startOnLoad: false,
				securityLevel: "strict",
				theme,
				fontFamily: MERMAID_FONT_FAMILY,
				useMaxWidth: false,
				htmlLabels: true,
				flowchart: {
					useMaxWidth: false,
					htmlLabels: true,
					nodeSpacing: 35,
					rankSpacing: 40,
					padding: 12
				},
				sequence: {
					useMaxWidth: false,
					actorFontFamily: MERMAID_FONT_FAMILY,
					messageFontFamily: MERMAID_FONT_FAMILY,
					noteFontFamily: MERMAID_FONT_FAMILY
				},
				themeVariables: {
					fontSize: "13px",
					fontFamily: MERMAID_FONT_FAMILY,
					lineHeight: "1.45"
				}
			};
		}
		function loadMermaid() {
			const w = window;
			if (w.mermaid?.render) return Promise.resolve(w.mermaid);
			if (cached) return cached;
			cached = (async () => {
				let lastErr = null;
				for (const url of MERMAID_CDN_URLS) try {
					await injectScript(url);
					const api = window.mermaid;
					if (api?.render) {
						try {
							api.initialize(buildMermaidInitConfig(pickTheme()));
						} catch {}
						return api;
					}
					lastErr = /* @__PURE__ */ new Error(`no mermaid api at ${url}`);
				} catch (err) {
					lastErr = err;
				}
				cached = null;
				throw lastErr instanceof Error ? lastErr : /* @__PURE__ */ new Error("mermaid load failed");
			})();
			return cached;
		}
		/**
		* 放大克隆:整段 outerHTML 原样返回(0.13.12)——mermaid 节点定位/label 排版
		* 大量靠内联 style,剥 style(0.13.11 的做法)会当场乱套;根 width/height 原样
		* 保留,放大层 CSS 的 max-width 规则统一限宽,不碰图内部结构。
		* 纯函数(字符串进出),供单测锁定「样式计数不变」这条回归。
		*/
		function cloneZoomSvg(outerHTML) {
			return outerHTML;
		}
		// src/client/MermaidBlock.tsx
		function MermaidBlock(props) {
			const [state, setState] = (0, react.useState)("idle");
			const [errMsg, setErrMsg] = (0, react.useState)("");
			const [showSource, setShowSource] = (0, react.useState)(false);
			const [fullSize, setFullSize] = (0, react.useState)(false);
			const [zoomed, setZoomed] = (0, react.useState)(false);
			const [zoomSvg, setZoomSvg] = (0, react.useState)("");
			const hostRef = (0, react.useRef)(null);
			const codeRef = (0, react.useRef)(null);
			const rootRef = (0, react.useRef)(null);
			const renderNow = (0, react.useCallback)(() => {
				setErrMsg("");
				try {
					(0, react_dom.flushSync)(() => {
						setShowSource(false);
						setState("rendering");
					});
				} catch {
					setShowSource(false);
					setState("rendering");
				}
				loadMermaid().then(async (api) => {
					if (!codeRef.current) throw new Error("mermaid host missing");
					codeRef.current.removeAttribute("data-processed");
					codeRef.current.textContent = props.code;
					try {
						await document.fonts?.ready;
					} catch {}
					await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
					if (!codeRef.current) throw new Error("mermaid host missing");
					for (let i = 0; i < 3; i++) {
						const r = codeRef.current.getBoundingClientRect();
						if (r.width > 0 && r.height > 0) break;
						await new Promise((resolve) => requestAnimationFrame(() => resolve()));
						if (!codeRef.current) throw new Error("mermaid host missing");
					}
					if (!codeRef.current) throw new Error("mermaid host missing");
					{
						const r = codeRef.current.getBoundingClientRect();
						if (r.width <= 0 || r.height <= 0) throw new Error("preview host has no size yet, retry");
					}
					await api.run({ nodes: [codeRef.current] });
					setState("ok");
				}).catch((err) => {
					setErrMsg(String(err?.message ?? err));
					setState("error");
				});
			}, [props.code]);
			const openZoom = () => {
				const svg = hostRef.current?.querySelector("svg");
				setZoomSvg(svg ? cloneZoomSvg(svg.outerHTML) : "");
				setZoomed(true);
			};
			(0, react.useEffect)(() => {
				setState("idle");
				setErrMsg("");
				setShowSource(false);
				setFullSize(false);
				setZoomed(false);
				setZoomSvg("");
			}, [props.code]);
			const autoTriedRef = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				if (state !== "idle" || autoTriedRef.current) return;
				const el = rootRef.current;
				if (!el || typeof IntersectionObserver === "undefined") {
					autoTriedRef.current = true;
					renderNow();
					return;
				}
				const io = new IntersectionObserver((entries) => {
					if (entries.some((e) => e.isIntersecting)) {
						autoTriedRef.current = true;
						io.disconnect();
						renderNow();
					}
				}, { rootMargin: "240px 0px" });
				io.observe(el);
				return () => io.disconnect();
			}, [state, props.code]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: C("dshwe-mm") + (fullSize ? ` ${C("dshwe-mm-full")}` : ""),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-mm-bar"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-md-lang"),
							children: "mermaid"
						}), state === "idle" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: renderNow,
							children: tr("mermaid.render")
						}) : state === "rendering" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: C("dshwe-note"),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("mermaid.loading")]
						}) : state === "ok" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: C("dshwe-mm-btns"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									onClick: openZoom,
									children: tr("mermaid.zoom")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn") + (fullSize ? ` ${C("dshwe-prevbtn-on")}` : ""),
									onClick: () => setFullSize((v) => !v),
									children: fullSize ? tr("mermaid.fit") : tr("mermaid.full")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									onClick: () => setShowSource((v) => !v),
									children: showSource ? tr("mermaid.diagram") : tr("mermaid.source")
								})
							]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: renderNow,
							children: tr("mermaid.retry")
						})]
					}),
					state === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-note dshwe-note-err"),
						children: [tr("mermaid.fail"), errMsg]
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						ref: hostRef,
						className: C("dshwe-mm-svg"),
						style: { display: (state === "rendering" || state === "ok") && !showSource ? void 0 : "none" },
						onClick: () => {
							if (state === "ok" && !showSource) openZoom();
						},
						title: state === "ok" && !showSource ? tr("mermaid.zoom") : void 0,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							ref: codeRef,
							className: "mermaid",
							children: props.code
						})
					}),
					state === "idle" || state === "error" || state === "ok" && showSource ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						className: C("dshwe-md-pre"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: props.code })
					}) : null,
					zoomed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoomOverlay, {
						onClose: () => setZoomed(false),
						children: zoomSvg !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-zoom-svg"),
							dangerouslySetInnerHTML: { __html: zoomSvg }
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: C("dshwe-md-pre"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: props.code })
						})
					}) : null
				]
			});
		}
		// src/client/mdRender.tsx
		function MdImageBlock(props) {
			const [loaded, setLoaded] = (0, react.useState)(true);
			const [failed, setFailed] = (0, react.useState)(false);
			const [attempt, setAttempt] = (0, react.useState)(0);
			const [zoomed, setZoomed] = (0, react.useState)(false);
			const resolved = resolveEmbeddedMediaRel(props.rawSrc, props.ctx.mdRel);
			if (resolved === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: C("dshwe-md-link"),
				children: props.alt !== "" ? props.alt : props.rawSrc
			});
			const external = isExternalEmbeddedSrc(resolved);
			const displayRel = resolved;
			const imgSrc = external ? resolved : mediaFileUrl(props.ctx.root, resolved);
			const meta = FILE_META[extOf(displayRel)] ?? DEFAULT_META;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: C("dshwe-md-imgblock"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: C("dshwe-md-imgbar"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileSvg, {
								color: meta[0],
								glyph: GLYPHS.image
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: C("dshwe-md-imgsrc"),
								title: `${displayRel}${props.alt !== "" ? `\n${props.alt}` : ""}`,
								children: displayRel
							}),
							!loaded ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-prevbtn"),
								onClick: () => {
									setFailed(false);
									setLoaded(true);
									setAttempt((a) => a + 1);
								},
								children: failed ? tr("md.image.retry") : tr("md.image.render")
							}) : failed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-prevbtn"),
								onClick: () => {
									setFailed(false);
									setAttempt((a) => a + 1);
								},
								children: tr("md.image.retry")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-prevbtn"),
								onClick: () => setZoomed(true),
								children: tr("md.image.zoom")
							})
						]
					}),
					loaded ? failed ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: C(C("dshwe-note") + " " + C("dshwe-md-imgerr")),
						children: [tr("md.image.fail"), props.alt !== "" ? ` — ${props.alt}` : ""]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
						className: C("dshwe-md-img"),
						src: imgSrc,
						alt: props.alt,
						loading: "lazy",
						title: tr("md.image.zoom"),
						onClick: () => setZoomed(true),
						onError: () => setFailed(true)
					}, attempt) : null,
					zoomed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoomOverlay, {
						onClose: () => setZoomed(false),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-zoom-imgwrap"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
								className: C("dshwe-zoom-img"),
								src: imgSrc,
								alt: props.alt
							})
						})
					}) : null
				]
			});
		}
		function renderMdInline(nodes, keyPrefix, ctx) {
			return nodes.map((n, i) => {
				const key = `${keyPrefix}-${i}`;
				if (n.t === "text") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react.Fragment, { children: n.text }, key);
				if (n.t === "code") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
					className: C("dshwe-md-code"),
					children: n.text
				}, key);
				if (n.t === "link") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: C("dshwe-md-link"),
					children: n.text
				}, key);
				if (n.t === "img") {
					if (ctx === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: C("dshwe-md-link"),
						children: n.alt !== "" ? n.alt : n.src
					}, key);
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MdImageBlock, {
						alt: n.alt,
						rawSrc: n.src,
						ctx
					}, key);
				}
				if (n.t === "b") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: renderMdInline(n.children, key, ctx) }, key);
				if (n.t === "i") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("em", { children: renderMdInline(n.children, key, ctx) }, key);
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("s", { children: renderMdInline(n.children, key, ctx) }, key);
			});
		}
		function renderMdBlocks(nodes, keyPrefix, ctx = null) {
			return nodes.map((n, i) => {
				const key = `${keyPrefix}-${i}`;
				if (n.t === "h") {
					const Tag = `h${n.level}`;
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
						className: C("dshwe-md-h") + ` ${C("dshwe-md-h" + n.level)}`,
						children: renderMdInline(n.inline, key, ctx)
					}, key);
				}
				if (n.t === "p") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: C("dshwe-md-p"),
					children: renderMdInline(n.inline, key, ctx)
				}, key);
				if (n.t === "svg") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(InlineSvgBlock, { text: n.text }, key);
				if (n.t === "code") {
					if (isMermaidLang(n.lang)) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MermaidBlock, {
						code: n.text,
						idKey: key
					}, key);
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("pre", {
						className: C("dshwe-md-pre"),
						children: [n.lang !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-md-lang"),
							children: n.lang
						}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: n.text })]
					}, key);
				}
				if (n.t === "quote") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("blockquote", {
					className: C("dshwe-md-quote"),
					children: renderMdBlocks(n.children, key, ctx)
				}, key);
				if (n.t === "hr") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("hr", { className: C("dshwe-md-hr") }, key);
				if (n.t === "ul") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
					className: C("dshwe-md-ul"),
					children: n.items.map((it, j) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: renderMdInline(it, `${key}-${j}`, ctx) }, `${key}-${j}`))
				}, key);
				if (n.t === "ol") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
					className: C("dshwe-md-ol"),
					start: n.start,
					children: n.items.map((it, j) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: renderMdInline(it, `${key}-${j}`, ctx) }, `${key}-${j}`))
				}, key);
				if (n.t === "task") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
					className: C("dshwe-md-task"),
					children: n.items.map((it, j) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: C("dshwe-md-check") + (n.checked[j] ? ` ${C("dshwe-md-check-on")}` : ""),
						"aria-hidden": "true",
						children: n.checked[j] ? "✓" : ""
					}), renderMdInline(it, `${key}-${j}`, ctx)] }, `${key}-${j}`))
				}, key);
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-md-tablewrap"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
						className: C("dshwe-md-table"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: n.head.map((c, j) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: renderMdInline(c, `${key}-h${j}`, ctx) }, `${key}-h${j}`)) }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: n.rows.map((r, j) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: r.map((c, k) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: renderMdInline(c, `${key}-r${j}c${k}`, ctx) }, `${key}-r${j}c${k}`)) }, `${key}-r${j}`)) })]
					})
				}, key);
			});
		}
		// src/client/workspace.ts
		const MARKER = "application/x-dsh-ws-file";
		let workspacesSvc = null;
		function setWorkspacesSvc(svc) {
			workspacesSvc = svc;
		}
		function getWorkspacesSvc() {
			return workspacesSvc;
		}
		const NOISE = [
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
		];
		const getCfg = getCfg$1;
		const setCfg = (patch) => {
			setCfg$1(patch);
			syncHostCfg();
		};
		const resetCfg = () => {
			resetCfg$1();
			syncHostCfg();
		};
		const subscribeCfg = subscribeCfg$1;
		const syncHostCfg = () => {
			api("config", { ignore: getCfg().hideNoise ? NOISE.slice() : [] }).catch(() => {});
		};
		syncHostCfg();
		/** 每会话 cwd 表(右栏接管按地址里的 sessionId 查根目录;每次 sessions 快照刷新全量重写) */
		const getSessionCwd = getSessionCwd$1;
		const setSessionCwd = setSessionCwd$1;
		const notifySessionCwds = notifySessionCwds$1;
		const setOpen = setOpen$1;
		const closeDrawer = () => {
			setOpen(false);
		};
		const setBridge = setBridge$1;
		const getBridge = getBridge$1;
		function invalidateFileCache() {
			setFileCache({
				root: null,
				files: []
			});
		}
		/** 当前工作区根目录(Panel 打开/切换时同步;也可由 apply() 通过 sessions 服务自动推导) */
		const setActiveRoot = (r) => {
			if (r !== getActiveWorkspaceRoot()) {
				setActiveWorkspaceRoot(r);
				if (r !== null) invalidateFileCache();
			}
		};
		/** 当前会话的 cwd(用于 @ 引用格式化:判断是否可用相对路径) */
		const setActiveCwd = setActiveCwd$1;
		/** 当前会话 id(mainView 行;预览记忆按它分桶,切会话各恢复各的) */
		const setActiveSessionId = setActiveSessionId$1;
		const getActiveSessionId = getActiveSessionId$1;
		const useActiveSessionId = useActiveSessionId$1;
		const emitRoot = emitRoot$1;
		const getEffectiveRoot = () => getActiveWorkspaceRoot() ?? getSessionsCwdRoot();
		const useEffectiveRoot = useEffectiveRoot$1;
		const useActiveCwd = useActiveCwd$1;
		/** 文件列表缓存:root → files (delegates to store) */
		async function fetchAllFiles(root) {
			const cache = getFileCache();
			if (cache.root === root && cache.files.length > 0) return cache.files;
			if (cache.promise) return cache.promise;
			const promise = (async () => {
				try {
					const res = await api("tree", {
						root,
						rel: "",
						depth: 10,
						maxEntries: 5e3
					});
					if (!res.ok || !res.entries) return [];
					const files = res.entries.map((e) => ({
						rel: e.rel,
						name: e.name,
						type: e.type,
						path: root.replace(/\/+$/, "") + "/" + e.rel
					}));
					setFileCache({
						root,
						files
					});
					return files;
				} catch {
					return [];
				} finally {
					setFileCache({ promise: null });
				}
			})();
			setFileCache({ promise });
			return promise;
		}
		/** 订阅每会话 cwd 表变化(正文重算目标根目录用)。 */
		const useCwdVersion = useCwdVersion$1;
		const useTakeoverCfg = useTakeoverCfg$1;
		// src/client/FileTabBody.tsx
		/** 右栏 tab 正文:选型命中后转交弹窗预览页;转交不可达时兜底预览 / 编辑 / 行号定位 / 变更重载。 */
		function FileTabBody(props) {
			const useTabInfo = props.useTabInfo;
			const useResource = props.useResource;
			const sessionId = props.sessionId;
			const { autoRefresh } = useTakeoverCfg();
			const cwdVersion = useCwdVersion();
			const tabInfo = typeof useTabInfo === "function" ? useTabInfo() : void 0;
			const contentId = tabInfo?.tab.contentId ?? "";
			const lineParam = tabInfo?.tab.navigation?.params?.line;
			const revision = tabInfo?.tab.navigation?.revision ?? 0;
			const signal = tabInfo?.tab.signal;
			const tabActions = tabInfo?.tab.actions;
			const liveVersion = (typeof useResource === "function" && contentId !== "" ? useResource(contentId) : void 0)?.value?.version;
			const target = (0, react.useMemo)(() => {
				return resolveTakeoverTarget(contentId, sessionId, getSessionCwd);
			}, [
				contentId,
				sessionId,
				cwdVersion
			]);
			const targetKey = "root" in target ? `${target.root}\n${target.rel}` : `err:${target.error}`;
			const canHandOff = "root" in target;
			const [state, setState] = (0, react.useState)({
				loading: true,
				error: null,
				data: null,
				page: 0,
				mode: "preview",
				editContent: "",
				dirty: false,
				saving: false,
				saveError: null,
				changed: false,
				version: void 0
			});
			const [mdView, setMdView] = (0, react.useState)(() => getSavedMdView());
			const [htmlView, setHtmlView] = (0, react.useState)(() => getSavedHtmlView());
			const [fontStep, setFontStep] = (0, react.useState)(0);
			const fontScale = [
				.85,
				1,
				1.18,
				1.36,
				1.56
			][Math.min(Math.max(fontStep + 1, 0), 4)] ?? 1;
			const preRef = (0, react.useRef)(null);
			const mdRef = (0, react.useRef)(null);
			const stateRef = (0, react.useRef)(state);
			stateRef.current = state;
			const autoRefreshRef = (0, react.useRef)(autoRefresh);
			autoRefreshRef.current = autoRefresh;
			const targetRef = (0, react.useRef)(target);
			targetRef.current = target;
			const tabActionsRef = (0, react.useRef)(tabActions);
			tabActionsRef.current = tabActions;
			const loadRef = (0, react.useRef)(async () => {});
			const liveVersionRef = (0, react.useRef)(liveVersion);
			liveVersionRef.current = liveVersion;
			const seenLineRef = (0, react.useRef)({
				revision: -1,
				line: void 0
			});
			const scrollingRef = (0, react.useRef)(false);
			const load = (0, react.useCallback)(async (root, rel, page, keepMode = false, via = "init") => {
				if (signal?.aborted) return;
				setState((prev) => ({
					...prev,
					loading: true,
					error: keepMode ? prev.error : null,
					page,
					mode: keepMode && prev.mode === "edit" ? "edit" : "preview",
					editContent: keepMode ? prev.editContent : "",
					dirty: keepMode ? prev.dirty : false,
					saving: false,
					saveError: null,
					changed: false,
					version: via === "reload" ? liveVersion ?? prev.version : prev.version
				}));
				try {
					const first = await api("peek", {
						root,
						rel,
						offset: page * 200,
						limit: 200
					});
					if (!first.ok) throw new Error(first.error ?? "unknown");
					if (signal?.aborted) return;
					const size = first.size ?? 0;
					const binary = first.binary === true;
					let data = first;
					if (!binary && size <= 524288) {
						const whole = await api("peek", {
							root,
							rel,
							whole: true
						});
						if (!whole.ok) throw new Error(whole.error ?? "unknown");
						data = whole;
					}
					if (signal?.aborted) return;
					setState((prev) => ({
						...prev,
						loading: false,
						error: null,
						data,
						page,
						mode: keepMode && prev.mode === "edit" ? "edit" : "preview",
						editContent: keepMode ? prev.editContent : "",
						dirty: keepMode ? prev.dirty : false,
						saving: false,
						saveError: null,
						changed: false,
						version: liveVersion ?? prev.version
					}));
				} catch (err) {
					if (signal?.aborted) return;
					setState((prev) => ({
						...prev,
						loading: false,
						data: prev.data,
						error: String(err?.message ?? err),
						page,
						mode: keepMode ? prev.mode : "preview",
						editContent: keepMode ? prev.editContent : "",
						dirty: keepMode ? prev.dirty : false,
						saving: false,
						saveError: null,
						changed: false,
						version: liveVersion ?? prev.version
					}));
				}
			}, [signal, liveVersion]);
			loadRef.current = load;
			const handedOffRef = (0, react.useRef)("");
			(0, react.useLayoutEffect)(() => {
				const t = targetRef.current;
				if (!("root" in t)) return;
				const handoffKey = `${t.root}\n${t.rel}\n${revision}\n${lineParam ?? ""}`;
				if (handedOffRef.current === handoffKey) return;
				handedOffRef.current = handoffKey;
				hideSidebarColumn();
				requestPreviewOpen(t.root, t.rel, basename(t.rel), parseSessionFileAddress(contentId)?.sessionId ?? sessionId ?? null);
				setOpen$1(true);
				closeTabAfterHandoff(tabActionsRef.current?.close);
				collapseSidebarIfExpanded();
			}, [
				targetKey,
				revision,
				lineParam
			]);
			(0, react.useEffect)(() => {
				const t = targetRef.current;
				if (!("root" in t)) return;
				if (seenLineRef.current.revision !== revision || seenLineRef.current.line !== lineParam) seenLineRef.current = {
					revision: -1,
					line: lineParam
				};
				loadRef.current(t.root, t.rel, pageForLine(lineParam ?? 1, 200));
			}, [targetKey, revision]);
			(0, react.useEffect)(() => {
				if (state.loading || state.error || !state.data || state.mode === "edit") return;
				const seen = seenLineRef.current;
				if (seen.revision === revision && seen.line === lineParam) return;
				seenLineRef.current = {
					revision,
					line: lineParam
				};
				const line = lineParam;
				if (line === void 0 || line <= 0) return;
				const page = Math.floor((line - 1) / 200);
				if (page !== state.page) {
					const t = targetRef.current;
					if ("root" in t) loadRef.current(t.root, t.rel, page);
					return;
				}
				const startLine = state.data.startLine ?? state.page * 200;
				const row = line - 1 - startLine;
				const host = preRef.current ?? mdRef.current;
				if (!host || row < 0) return;
				scrollingRef.current = true;
				const lh = parseFloat(getComputedStyle(host).lineHeight || "0") || 18;
				const top = host.scrollTop;
				host.scrollTop = Math.max(0, top + row * lh - 24);
				window.setTimeout(() => {
					scrollingRef.current = false;
				}, 450);
				if (preRef.current && state.data.content) {
					const el = preRef.current.querySelectorAll(":scope > [data-line]")[row];
					if (el) {
						el.dataset.dshweLine = "1";
						window.setTimeout(() => {
							delete el.dataset.dshweLine;
						}, 3e3);
					}
				}
			}, [
				state.data,
				state.loading,
				state.error,
				state.mode,
				revision,
				lineParam,
				targetKey
			]);
			(0, react.useEffect)(() => {
				if (liveVersion === void 0) return;
				const cur = stateRef.current;
				if (cur.version === void 0) {
					setState((prev) => ({
						...prev,
						version: liveVersion
					}));
					return;
				}
				if (liveVersion === cur.version) return;
				if (cur.mode === "edit" && cur.dirty) {
					setState((prev) => ({
						...prev,
						changed: true,
						version: liveVersion
					}));
					return;
				}
				if (autoRefreshRef.current) {
					const t = targetRef.current;
					if ("root" in t) loadRef.current(t.root, t.rel, cur.page, false, "reload");
				} else setState((prev) => ({
					...prev,
					changed: true,
					version: liveVersion
				}));
			}, [liveVersion, targetKey]);
			(0, react.useEffect)(() => {
				const acts = tabActionsRef.current;
				if (!acts?.bindCommands) return;
				return acts.bindCommands({ refresh: () => {
					const t = targetRef.current;
					if ("root" in t) loadRef.current(t.root, t.rel, stateRef.current.page, false, "reload");
				} });
			}, [tabActions, targetKey]);
			const reloadNow = () => {
				if ("root" in target) load(target.root, target.rel, stateRef.current.page, false, "reload");
			};
			const enterEdit = async () => {
				const cur = stateRef.current;
				if (!cur.data || cur.data.binary || (cur.data.size ?? 0) > 524288 || !("root" in target)) return;
				let full = cur.data.content ?? "";
				if (cur.data.hasMore) {
					const res2 = await api("peek", {
						root: target.root,
						rel: target.rel,
						whole: true
					});
					if (!res2.ok || res2.content == null) return;
					full = res2.content;
				}
				setState((prev) => ({
					...prev,
					mode: "edit",
					editContent: full,
					dirty: false,
					saveError: null
				}));
			};
			const saveEdit = async () => {
				const cur = stateRef.current;
				if (!("root" in target) || cur.mode !== "edit" || cur.saving) return;
				setState((prev) => ({
					...prev,
					saving: true,
					saveError: null
				}));
				try {
					const expected = cur.data?.size ?? (cur.editContent.length ? void 0 : 0);
					const res2 = await api("write", {
						root: target.root,
						rel: target.rel,
						content: cur.editContent,
						expectedSize: expected
					});
					if (!res2.ok) {
						setState((prev) => ({
							...prev,
							saving: false,
							saveError: tr("edit.save.fail") + (res2.error === "file-changed" ? "文件已被外部修改" : res2.error ?? "unknown")
						}));
						return;
					}
					setState((prev) => ({
						...prev,
						saving: false,
						dirty: false,
						mode: "preview",
						changed: false,
						data: prev.data ? {
							...prev.data,
							content: prev.editContent,
							size: res2.size ?? prev.data.size,
							lineCount: prev.editContent.length === 0 ? 0 : prev.editContent.split("\n").length
						} : prev.data,
						version: liveVersion ?? prev.version
					}));
				} catch (err) {
					setState((prev) => ({
						...prev,
						saving: false,
						saveError: tr("edit.save.fail") + String(err?.message ?? err)
					}));
				}
			};
			const exitEdit = (keep) => {
				if (keep) {
					saveEdit();
					return;
				}
				setState((prev) => ({
					...prev,
					mode: "preview",
					editContent: "",
					dirty: false,
					saveError: null
				}));
			};
			const reviewCoords = parseChangesReviewAddress(contentId);
			if (canHandOff && reviewCoords === void 0) return null;
			if (reviewCoords !== void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReviewTabBody, {
				coords: reviewCoords,
				navParams: tabInfo?.tab.navigation?.params,
				revision,
				sessionId: props.sessionId,
				tabActions
			});
			if (!("root" in target)) {
				const msg = target.error === "dir" ? tr("takeover.dir") : target.error === "outside" ? tr("takeover.outside") : target.error === "noroot" ? tr("takeover.noroot") : tr("takeover.invalid");
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-tabpage"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-note"),
						children: msg
					})
				});
			}
			const name = basename(target.rel);
			const d = state.data;
			const isEdit = state.mode === "edit";
			const isMd = isMarkdownFile(name);
			const isHtml = isHtmlFile(name);
			const mdRendered = isMd && !isEdit && !state.loading && state.error === null && !!d && !d.binary && d.hasMore !== true && state.page === 0;
			const htmlRendered = isHtml && !isEdit && !state.loading && state.error === null && !!d && !d.binary && d.hasMore !== true && state.page === 0;
			const canInline = !state.loading && !state.error && !!d && !d.binary && mediaTypeOf(name) === void 0 && (d.size ?? 0) <= 32768;
			const canEdit = !state.loading && !state.error && !!d && !d.binary && mediaTypeOf(name) === void 0 && (d.size ?? 0) <= 524288;
			const metaBits = [];
			if (d?.size != null) metaBits.push(fmtSize(d.size));
			if (d?.lineCount != null && d.lineCount > 0) metaBits.push(tr("preview.lines", { n: d.lineCount }));
			if (!isEdit && (state.page > 0 || d?.hasMore === true)) metaBits.push(tr("preview.page", { n: state.page + 1 }));
			if (isEdit && state.dirty) metaBits.push(tr("edit.dirty"));
			let contentArea;
			if (state.loading) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-note"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("read")]
			});
			else if (state.error) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-note dshwe-note-err"),
				children: [tr("read.fail"), state.error]
			});
			else if (mediaTypeOf(name) !== void 0) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MediaPreview, {
				root: target.root,
				rel: target.rel,
				name
			});
			else if (d?.binary) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: C("dshwe-note"),
				children: tr("binary")
			});
			else if (isEdit) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
				className: C("dshwe-editor"),
				value: state.editContent,
				spellCheck: false,
				onChange: (e) => setState((prev) => ({
					...prev,
					editContent: e.target.value,
					dirty: true
				}))
			});
			else if (mdRendered && mdView === "rendered") contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				ref: mdRef,
				className: C("dshwe-md"),
				style: { fontSize: `${fontScale}em` },
				children: renderMdBlocks(parseMarkdown(d?.content ?? ""), target.rel, {
					root: target.root,
					mdRel: target.rel
				})
			});
			else if (htmlRendered && htmlView === "rendered") contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("iframe", {
				className: C("dshwe-html"),
				sandbox: "",
				srcDoc: d?.content ?? "",
				title: name,
				referrerPolicy: "no-referrer"
			});
			else {
				const lines = (d?.content ?? "").split("\n");
				const startLine = d?.startLine ?? state.page * 200;
				contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					ref: preRef,
					className: C("dshwe-preview-pre"),
					style: { fontSize: `${fontScale}em` },
					children: lines.map((ln, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"data-line": startLine + i + 1,
						children: i === lines.length - 1 ? ln : ln + "\n"
					}, i))
				});
			}
			const insertRef = () => {
				const p = getCfg().refStyle === "relative" && target.root === getActiveCwd() ? displayPath(target.rel) : displayPath(`${target.root.replace(/\/+$/, "")}/${target.rel}`);
				getBridge()?.insert(`@${p}`);
			};
			const insertBody = async () => {
				if (!d || d.binary || (d.size ?? 0) > 32768 || !("root" in target)) return;
				const res2 = await api("peek", {
					root: target.root,
					rel: target.rel,
					whole: true
				});
				if (!res2.ok || res2.content == null) return;
				getBridge()?.insert(res2.content);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-tabpage"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-preview-head"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: C("dshwe-preview-name"),
								title: displayPath(`${target.root.replace(/\/+$/, "")}/${target.rel}`),
								children: target.rel
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: C("dshwe-preview-meta"),
								children: metaBits.join(" · ")
							}),
							isEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								state.saving ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: C("dshwe-edit-saving"),
									children: tr("edit.saving")
								}) : null,
								state.saveError ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: C("dshwe-edit-saveerr"),
									children: state.saveError
								}) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									disabled: state.saving || !state.dirty,
									onClick: () => void saveEdit(),
									children: tr("edit.save")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									onClick: () => exitEdit(false),
									children: tr("edit.discard")
								})
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								(state.page > 0 || d?.hasMore === true) && !state.loading ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-pager-btn"),
									disabled: state.page === 0 || state.loading,
									onClick: () => void load(target.root, target.rel, state.page - 1),
									title: tr("preview.prev"),
									"aria-label": tr("preview.prev"),
									children: "‹"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-pager-btn"),
									disabled: d?.hasMore !== true || state.loading,
									onClick: () => void load(target.root, target.rel, state.page + 1),
									title: tr("preview.next"),
									"aria-label": tr("preview.next"),
									children: "›"
								})] }) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-pager-btn"),
									disabled: fontStep <= -1 || state.loading || htmlRendered && htmlView === "rendered",
									onClick: () => setFontStep((s) => Math.max(-1, s - 1)),
									title: tr("font.dec"),
									"aria-label": tr("font.dec"),
									children: "A-"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-pager-btn"),
									disabled: fontStep >= 3 || state.loading || htmlRendered && htmlView === "rendered",
									onClick: () => setFontStep((s) => Math.min(3, s + 1)),
									title: tr("font.inc"),
									"aria-label": tr("font.inc"),
									children: "A+"
								}),
								mdRendered ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn") + (mdView === "source" ? ` ${C("dshwe-prevbtn-on")}` : ""),
									onClick: () => {
										const v = mdView === "rendered" ? "source" : "rendered";
										setMdView(v);
										saveMdView(v);
									},
									title: mdView === "rendered" ? tr("md.source.tip") : tr("md.rendered.tip"),
									children: mdView === "rendered" ? tr("md.source") : tr("md.rendered")
								}) : null,
								htmlRendered ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn") + (htmlView === "source" ? ` ${C("dshwe-prevbtn-on")}` : ""),
									onClick: () => {
										const v = htmlView === "rendered" ? "source" : "rendered";
										setHtmlView(v);
										saveHtmlView(v);
									},
									title: htmlView === "rendered" ? tr("html.source.tip") : tr("html.rendered.tip"),
									children: htmlView === "rendered" ? tr("html.source") : tr("html.rendered")
								}) : null,
								canEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									onClick: () => void enterEdit(),
									children: tr("edit")
								}) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: C("dshwe-prevbtn"),
									disabled: state.loading,
									onClick: reloadNow,
									title: tr("takeover.reload"),
									"aria-label": tr("takeover.reload"),
									children: tr("takeover.reload")
								})
							] })
						]
					}),
					state.changed ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-changedbar"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: tr("takeover.changed") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: reloadNow,
							children: tr("takeover.reloadNow")
						})]
					}) : null,
					contentArea,
					!isEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-preview-actions"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: insertRef,
							children: tr("btn.ref")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							disabled: !canInline,
							title: canInline ? tr("btn.content.tip") : tr("btn.content.no"),
							onClick: () => void insertBody(),
							children: tr("btn.content")
						})]
					}) : null
				]
			});
		}
		/** 手动高度 localStorage key。 */
		const POPUP_MANUAL_KEY = "dshwe.popupH.v1";
		/** 手动宽度 localStorage key。 */
		const POPUP_MANUAL_W_KEY = "dshwe.popupW.v1";
		/** 默认宽度 = 会话列宽比例(略过半)。 */
		const POPUP_DEFAULT_WIDTH_RATIO = .55;
		/**
		* 自动高度数学(measurePopup 的 DOM-free 部分)。
		* @param top - 弹窗顶部(固定视口顶边距,与全屏同锚点)。
		* @param bottomLimit - 底部上限(输入框顶部 + 盖深,无输入框时 vh − 48)。
		* @param vh - 视口高度(移动端取 min(innerHeight, visualViewport.height))。
		* @returns 钳制到 [minH, vh − top − 16] 的高度;空间不足保底 minH(允许轻微盖住输入框)。
		*/
		function autoPopupHeight(top, bottomLimit, vh, minH = 320) {
			const maxH = Math.max(minH, vh - top - 16);
			return Math.min(Math.max(minH, bottomLimit - top), maxH);
		}
		/**
		* 默认顶部:上界 = max(POPUP_TOP_MARGIN, 标题栏高度, header 顶部)。
		* 桌面宿主正式契约:根元素带 data-windows-titlebar 且内联
		* --dsh-windows-titlebar-height(px 标题栏高度),dockkit 浮窗同款读法
		* (floatBounds().top;CSS calc(var(--dsh-windows-titlebar-height) + 20px),
		* 全屏回落 20px)。普通态与全屏共用此下限,测不到(普通浏览器无此属性)
		* 退 header 顶部,再退 POPUP_TOP_MARGIN。不判断宿主类型,一套公式通用。
		*/
		function autoPopupTop(headerTop, titlebarHeight) {
			const bounds = [headerTop, titlebarHeight].filter((n) => typeof n === "number" && Number.isFinite(n));
			if (bounds.length === 0) return 8;
			return Math.max(8, ...bounds.map((n) => Math.round(n)));
		}
		/**
		* 解析桌面标题栏高度 CSS 变量值(纯函数):'36px' → 36;非法/空 → null。
		* 调用方从根元素 getComputedStyle 取 --dsh-windows-titlebar-height。
		*/
		function parseTitlebarHeight(raw) {
			if (raw === null || raw === void 0) return null;
			const n = Number.parseFloat(String(raw).trim());
			return Number.isFinite(n) && n > 0 ? n : null;
		}
		/**
		* 默认底部上限:输入框顶部 + 固定盖深(12px,不超过半行文字)。无输入框时退 vh − 48。
		*/
		function autoPopupBottom(composerTop, vh) {
			if (composerTop === null || !Number.isFinite(composerTop)) return vh - 48;
			return Math.round(composerTop) + 12;
		}
		/**
		* 默认宽度:会话列宽 * 55%(略过半),钳制到 [minW, vw − 32]。
		* 会话列宽不可测时退设置页宽度(c.width)。
		*/
		function autoPopupWidth(colWidth, vw, fallback, minW = 280) {
			return clampPopupWidth(colWidth !== null && Number.isFinite(colWidth) && colWidth > 0 ? Math.round(colWidth * POPUP_DEFAULT_WIDTH_RATIO) : fallback, vw, minW);
		}
		/**
		* 手动高度钳制(拖拽中 / 渲染时用,顺手取整)。
		*/
		function clampPopupHeight(h, top, vh, minH = 320) {
			const maxH = Math.max(minH, vh - top - 16);
			return Math.min(Math.max(minH, Math.round(h)), maxH);
		}
		/**
		* 读手动高度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落自动高度)。
		*/
		function loadManualHeight(key = POPUP_MANUAL_KEY) {
			try {
				if (typeof window === "undefined" || !window.localStorage) return null;
				const raw = window.localStorage.getItem(key);
				if (raw == null || raw === "") return null;
				const n = Number(raw);
				return Number.isFinite(n) && n > 0 ? n : null;
			} catch {
				return null;
			}
		}
		/**
		* 写手动高度:null 清除(恢复自动);存储不可用时静默忽略,自动高度兜底。
		*/
		function saveManualHeight(h, key = POPUP_MANUAL_KEY) {
			try {
				if (typeof window === "undefined" || !window.localStorage) return;
				if (h == null) window.localStorage.removeItem(key);
				else window.localStorage.setItem(key, String(Math.round(h)));
			} catch {}
		}
		/**
		* 手动宽度钳制(拖拽中 / 渲染时用,顺手取整)。
		* @param w - 拖拽目标宽度;左边缘左拉变宽(增量为负),右推变窄。
		* @param vw - 视口宽度;最大留 16px 边距,手机上自动收窄不挤出屏幕。
		*/
		function clampPopupWidth(w, vw, minW = 280) {
			const maxW = Math.max(minW, vw - 32);
			return Math.min(Math.max(minW, Math.round(w)), maxW);
		}
		/**
		* 读手动宽度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落设置页宽度)。
		*/
		function loadManualWidth(key = POPUP_MANUAL_W_KEY) {
			try {
				if (typeof window === "undefined" || !window.localStorage) return null;
				const raw = window.localStorage.getItem(key);
				if (raw == null || raw === "") return null;
				const n = Number(raw);
				return Number.isFinite(n) && n > 0 ? n : null;
			} catch {
				return null;
			}
		}
		/**
		* 写手动宽度:null 清除(恢复设置页宽度);存储不可用时静默忽略。
		*/
		function saveManualWidth(w, key = POPUP_MANUAL_W_KEY) {
			try {
				if (typeof window === "undefined" || !window.localStorage) return;
				if (w == null) window.localStorage.removeItem(key);
				else window.localStorage.setItem(key, String(Math.round(w)));
			} catch {}
		}
		/**
		* 渲染时钳制已存的手动尺寸:localStorage 的旧值可能来自更大的视口,
		* 直接使用会溢出当前窗口。null 保持 null(回落自动高度/设置宽度)。
		*/
		function clampStoredHeight(h, top, vh) {
			return h == null ? null : clampPopupHeight(h, top, vh);
		}
		/** 渲染时钳制已存的手动宽度,逻辑同上。 */
		function clampStoredWidth(w, vw) {
			return w == null ? null : clampPopupWidth(w, vw);
		}
		// src/client/hostDom.ts
		const viewportHeight = () => Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
		const measurePopup = () => {
			const vh = viewportHeight();
			const header = queryHeader();
			const hr = rectOf(header);
			const top = autoPopupTop(isVisibleRect(hr) ? hr.top : null, measureTitlebarHeight());
			const composer = queryComposer();
			const cr = rectOf(composer);
			return {
				top,
				height: autoPopupHeight(top, autoPopupBottom(isVisibleRect(cr) ? cr.top : null, vh), vh)
			};
		};
		/** 读桌面标题栏高度:根元素 data-windows-titlebar + CSS 变量(与 dockkit 同款)。 */
		const measureTitlebarHeight = () => {
			try {
				const root = document.documentElement;
				if (!root.hasAttribute("data-windows-titlebar")) return null;
				return parseTitlebarHeight(getComputedStyle(root).getPropertyValue("--dsh-windows-titlebar-height"));
			} catch {
				return null;
			}
		};
		/** 默认宽度测量:会话列宽(主窗口去掉左侧边栏)的 55%;不可测退设置页宽度。 */
		const measureDefaultWidth = (fallback) => {
			try {
				const composer = queryComposer();
				const cr = rectOf(composer);
				if (composer instanceof HTMLElement && isVisibleRect(cr)) {
					let p = composer.parentElement;
					while (p && p !== document.body) {
						const r = rectOf(p);
						if (isVisibleRect(r) && r.width >= cr.width + 40 && r.top <= cr.top - 100) return autoPopupWidth(r.width, window.innerWidth, fallback);
						p = p.parentElement;
					}
				}
			} catch {}
			return clampPopupWidth(fallback, window.innerWidth);
		};
		const measureFullscreen = () => {
			const vh = viewportHeight();
			const vw = window.innerWidth;
			const header = queryHeader();
			const composer = queryComposer();
			const details = pickVisible("[data-slot=\"details\"]");
			const composerRect = rectOf(composer);
			const dtRect = rectOf(details);
			let colRect = null;
			let colLeft = null;
			if (composer instanceof HTMLElement && isVisibleRect(composerRect)) {
				let p = composer.parentElement;
				while (p && p !== document.body) {
					const r = rectOf(p);
					if (isVisibleRect(r) && r.width >= composerRect.width + 40) {
						if (colLeft === null) colLeft = r.left;
						if (r.top <= composerRect.top - 100) {
							colRect = r;
							break;
						}
					}
					p = p.parentElement;
				}
			}
			if (!colRect) {
				const col = queryConvCol(header);
				const r = rectOf(col);
				if (isVisibleRect(r)) colRect = r;
			}
			const left = colRect ? Math.round(colRect.left) + 8 : colLeft !== null ? Math.round(colLeft) + 8 : 16;
			const right = isVisibleRect(dtRect) && dtRect.left > left ? Math.round(dtRect.left) - 8 : vw - 16;
			const top = measureTitlebarHeight() ?? 0;
			const bottomLimit = vh - 8;
			return {
				top,
				left,
				width: Math.max(320, right - left),
				height: Math.max(320, bottomLimit - top)
			};
		};
		const rectOf = (el) => el instanceof HTMLElement ? el.getBoundingClientRect() : null;
		const isVisibleRect = (r) => !!r && r.width > 0 && r.height > 0;
		function pickVisible(sel) {
			const all = Array.from(document.querySelectorAll(sel));
			let best = null;
			let bestArea = 0;
			for (const el of all) {
				const r = rectOf(el);
				if (!isVisibleRect(r)) continue;
				const area = r.width * r.height;
				if (area > bestArea) {
					bestArea = area;
					best = el;
				}
			}
			return best;
		}
		const queryComposer = () => pickVisible("[data-slot=\"conversation.composer.bar\"], [data-slot=\"conversation.composer\"], [data-composer-card]");
		const queryConvCol = (header) => {
			const viaHeader = header instanceof HTMLElement ? header.closest("[data-slot=\"conversation\"]") : null;
			if (viaHeader instanceof HTMLElement && isVisibleRect(rectOf(viaHeader))) return viaHeader;
			return pickVisible("[data-slot=\"conversation\"]");
		};
		const queryHeader = () => pickVisible("[data-slot=\"conversation.session.header\"]");
		function isSignificantMove(dx, dy) {
			return Math.hypot(dx, dy) > 10;
		}
		function decideGesture(phase, sample) {
			if (phase === "menu" || phase === "dragging" || phase === "cancelled") return phase;
			const moved = isSignificantMove(sample.dx, sample.dy);
			if (sample.elapsed < 400) return moved ? "cancelled" : "idle";
			if (moved) return "dragging";
			if (sample.elapsed >= 1200) return "menu";
			return "armed";
		}
		function isSelfOrSubtree(sourceRel, targetRel) {
			const source = sourceRel.replace(/^\/+|\/+$/g, "");
			const target = targetRel.replace(/^\/+|\/+$/g, "");
			if (source === "") return false;
			return target === source || target.startsWith(source + "/");
		}
		function decideDrop(payload, targetRel, targetType, panelRoot) {
			if (payload === null || payload.rel === void 0 || payload.rel === "") return { kind: "ignore" };
			if (targetType !== "directory") return { kind: "ignore" };
			const root = payload.root ?? panelRoot;
			if (root === null || root === "") return { kind: "ignore" };
			if (panelRoot !== null && root !== panelRoot) return { kind: "ignore" };
			const destRel = targetRel.replace(/^\/+|\/+$/g, "");
			if (payload.rel === destRel || isSelfOrSubtree(payload.rel, destRel)) return { kind: "ignore" };
			return {
				kind: "move",
				root,
				source: payload.rel,
				destRel
			};
		}
		// src/client/panelReducer.ts
		/**
		* Panel 会话/根目录/预览恢复状态机(纯函数,无 React 依赖)。
		*
		* Ticket 02 聚焦此前反复出 bug 的一层:会话切换、根目录切换、接管请求消费、
		* 旧会话预览持久化与新会话恢复判定。文件树加载(dirs)、搜索结果、字体缩放
		* 等展示状态仍留在 Panel 组件内(Ticket 03 继续收敛)。
		*
		* 设计要点:
		* - tab/preview/followRoot/handledSeq 是状态本源,不再用 useRef 镜像;
		* - SESSION_CHANGED / ROOT_CHANGED 动作返回 effects 描述,组件按序执行
		*   (持久化旧会话、同步宿主根、加载目录、恢复/打开预览),reducer 本身
		*   不做 IO、不写 previewState,纯可测;
		* - 恢复分支只读目标会话已保存的 tab(经 effects 由组件查 previewState),
		*   绝不读"上一个渲染"的 tab。
		*/
		function initialPanelState(sessionId, root, workspaceRoot, savedTab) {
			return {
				sessionId,
				root,
				workspaceRoot,
				tab: savedTab ?? "files",
				previewRef: null,
				followSessionRoot: true,
				handledOpenSeq: 0
			};
		}
		function entryFromRef(ref) {
			return {
				name: ref.name,
				type: "file",
				path: `${ref.root.replace(/\/+$/, "")}/${ref.rel}`,
				rel: ref.rel,
				size: ref.size
			};
		}
		function refFromEntry(entry, previewRoot) {
			if (previewRoot === null) return null;
			return {
				root: previewRoot,
				rel: entry.rel,
				name: entry.name,
				size: entry.size
			};
		}
		/**
		* 根 effect 的纯决策核心:给定目标会话/根的已保存快照,决定恢复行为。
		* 供 SESSION_CHANGED / ROOT_CHANGED 复用,也可独立单测。
		*
		* - 用户已钉 files(目标会话 savedTab === 'files')时不抢回 preview;
		* - 接管 pending 命中(同根、seq 未消费、savedTab 非 files)优先于旧预览恢复;
		* - 有可恢复预览则切 preview 页并恢复;
		* - 否则:内存预览属于当前会话/当前根以外的外部预览时保留内容只切文件页;
		*   内存无预览(或属于旧会话残留)时清空并落到目标会话保存的 tab(preview 读不出内容时回 files)。
		*/
		function decideRootRestore(input) {
			const { sessionId, root, savedTab, savedPreview, pending, handledOpenSeq, currentPreview, switchedSession, followSessionRoot = true } = input;
			const effects = [];
			if (pending !== null && previewOpenRequestForSession(pending, sessionId) && savedTab !== "files" && sameRootPath(pending.root, root) && pending.seq > handledOpenSeq) {
				const entry = {
					name: pending.name,
					type: "file",
					path: `${root.replace(/\/+$/, "")}/${pending.rel}`,
					rel: pending.rel,
					size: null
				};
				effects.push({
					kind: "open-pending",
					entry,
					resetViews: false
				});
				effects.push({
					kind: "save-tab",
					sessionId,
					root,
					tab: "preview"
				});
				return {
					tab: "preview",
					previewRef: {
						root,
						rel: pending.rel,
						name: pending.name,
						size: null
					},
					followSessionRoot: false,
					handledOpenSeq: pending.seq,
					effects
				};
			}
			if (shouldRestorePreview(savedPreview, root) && savedTab !== "files") {
				effects.push({
					kind: "restore-saved",
					entry: entryFromRef(savedPreview),
					saved: savedPreview
				});
				return {
					tab: "preview",
					previewRef: {
						root: savedPreview.root,
						rel: savedPreview.rel,
						name: savedPreview.name,
						size: savedPreview.size
					},
					followSessionRoot: false,
					handledOpenSeq,
					effects
				};
			}
			if (!switchedSession && currentPreview !== null) return {
				tab: "files",
				previewRef: currentPreview,
				followSessionRoot,
				handledOpenSeq,
				effects
			};
			return {
				tab: savedTab === "preview" ? "files" : savedTab ?? "files",
				previewRef: null,
				followSessionRoot: true,
				handledOpenSeq,
				effects
			};
		}
		function panelReducer(state, action) {
			switch (action.type) {
				case "MARK_HANDLED": return {
					state: {
						...state,
						handledOpenSeq: Math.max(state.handledOpenSeq, action.seq)
					},
					effects: []
				};
				case "SET_FOLLOW": return {
					state: {
						...state,
						followSessionRoot: action.follow
					},
					effects: []
				};
				case "APPLY_RESTORE": return {
					state: {
						...state,
						tab: action.tab,
						previewRef: action.previewRef,
						followSessionRoot: action.followSessionRoot,
						handledOpenSeq: Math.max(state.handledOpenSeq, action.handledOpenSeq)
					},
					effects: []
				};
				case "PREVIEW_REF_SET": return {
					state: {
						...state,
						previewRef: action.ref
					},
					effects: []
				};
				case "SET_TAB": return {
					state: {
						...state,
						sessionId: action.sessionId,
						root: action.root,
						tab: action.tab
					},
					effects: [{
						kind: "save-tab",
						sessionId: action.sessionId,
						root: action.root,
						tab: action.tab
					}]
				};
				case "FOLLOW_CWD":
					if (!state.followSessionRoot) return {
						state,
						effects: []
					};
					if (action.root === state.root) return {
						state,
						effects: []
					};
					return {
						state: {
							...state,
							root: action.root
						},
						effects: []
					};
				case "OPEN_PREVIEW": {
					const ref = refFromEntry(action.entry, action.previewRoot);
					return {
						state: {
							...state,
							sessionId: action.sessionId,
							root: action.root,
							tab: "preview",
							previewRef: ref,
							followSessionRoot: false
						},
						effects: [...ref ? [{
							kind: "save-tab",
							sessionId: action.sessionId,
							root: action.root,
							tab: "preview"
						}] : []]
					};
				}
				case "CLOSE_PREVIEW": {
					const effects = [{
						kind: "clear-saved-preview",
						sessionId: action.sessionId,
						root: action.root
					}, {
						kind: "save-tab",
						sessionId: action.sessionId,
						root: action.workspaceRoot ?? action.root,
						tab: "files"
					}];
					return {
						state: {
							...state,
							sessionId: action.sessionId,
							root: action.workspaceRoot ?? state.root,
							tab: "files",
							previewRef: null,
							followSessionRoot: true
						},
						effects
					};
				}
				case "PREVIEW_LOAD_FAILED":
					if (state.previewRef === null || state.previewRef.rel !== action.rel) return {
						state,
						effects: []
					};
					return {
						state: {
							...state,
							tab: "files",
							previewRef: null
						},
						effects: [{
							kind: "clear-saved-preview",
							sessionId: action.sessionId,
							root: action.root
						}, {
							kind: "save-tab",
							sessionId: action.sessionId,
							root: action.root,
							tab: "files"
						}]
					};
				case "TAKEOVER_REQUEST": {
					const req = action.request;
					if (req.seq <= state.handledOpenSeq) return {
						state,
						effects: []
					};
					if (!previewOpenRequestForSession(req, action.sessionId)) return {
						state,
						effects: []
					};
					if (action.root === null || !sameRootPath(req.root, action.root)) return {
						state: {
							...state,
							sessionId: action.sessionId,
							tab: "preview",
							previewRef: state.previewRef,
							followSessionRoot: false,
							root: req.root
						},
						effects: [{
							kind: "save-tab",
							sessionId: action.sessionId,
							root: action.root,
							tab: "preview"
						}]
					};
					const entry = {
						name: req.name,
						type: "file",
						path: `${action.root.replace(/\/+$/, "")}/${req.rel}`,
						rel: req.rel,
						size: null
					};
					return {
						state: {
							...state,
							sessionId: action.sessionId,
							root: action.root,
							tab: "preview",
							previewRef: {
								root: action.root,
								rel: req.rel,
								name: req.name,
								size: null
							},
							followSessionRoot: false,
							handledOpenSeq: req.seq
						},
						effects: [{
							kind: "open-pending",
							entry,
							resetViews: true
						}, {
							kind: "save-tab",
							sessionId: action.sessionId,
							root: action.root,
							tab: "preview"
						}]
					};
				}
				case "SESSION_CHANGED":
				case "ROOT_CHANGED": {
					const switched = action.type === "SESSION_CHANGED" && state.sessionId !== action.sessionId;
					return {
						state: {
							...state,
							sessionId: action.sessionId,
							root: action.root,
							workspaceRoot: action.workspaceRoot,
							previewRef: switched ? null : state.previewRef,
							followSessionRoot: switched ? true : state.followSessionRoot
						},
						effects: []
					};
				}
				default: return {
					state,
					effects: []
				};
			}
		}
		/** 把当前(即将离开的)会话状态序列化为持久化入参:纯函数,供组件在 cleanup 中调用。 */
		function snapshotForPersist(state) {
			return {
				sessionId: state.sessionId,
				root: state.root,
				preview: state.previewRef,
				tab: state.tab
			};
		}
		// src/client/Panel.tsx
		function Panel(props) {
			const cwd = useActiveCwd() ?? void 0;
			const sessionId = useActiveSessionId();
			const treeRef = (0, react.useRef)(null);
			const previewContainerRef = (0, react.useRef)(null);
			const previewScrollHostRef = (0, react.useRef)(null);
			const findPreviewScrollHost = (0, react.useCallback)(() => {
				if (previewScrollHostRef.current && document.contains(previewScrollHostRef.current)) return previewScrollHostRef.current;
				const rootEl = previewContainerRef.current;
				if (!rootEl) return null;
				const found = rootEl.querySelector(`.${C("dshwe-md")}, .${C("dshwe-preview-pre")}`);
				if (found) previewScrollHostRef.current = found;
				return found;
			}, []);
			const effRoot = useEffectiveRoot();
			const panelRef = (0, react.useRef)(initialPanelState(sessionId, effRoot, cwd ?? effRoot, getSavedTab(getActiveSessionId(), getEffectiveRoot())));
			const [panelTick, setPanelTick] = (0, react.useState)(0);
			const panel = panelRef.current;
			const root = panel.root;
			const tab = panel.tab;
			const dispatchPanel = (0, react.useCallback)((action) => {
				const transition = panelReducer(panelRef.current, action);
				panelRef.current = transition.state;
				setPanelTick((n) => n + 1);
				return transition;
			}, []);
			const setRoot = (0, react.useCallback)((r) => {
				dispatchPanel({
					type: panelRef.current.sessionId === null ? "ROOT_CHANGED" : "ROOT_CHANGED",
					sessionId: panelRef.current.sessionId,
					root: r,
					workspaceRoot: panelRef.current.workspaceRoot
				});
			}, [dispatchPanel]);
			const setTab = (0, react.useCallback)((t) => {
				const cur = panelRef.current;
				dispatchPanel({
					type: "SET_TAB",
					tab: t,
					sessionId: cur.sessionId,
					root: cur.root
				});
			}, [dispatchPanel]);
			const [dirs, setDirs] = (0, react.useState)({});
			const [expanded, setExpanded] = (0, react.useState)({});
			const [filter, setFilter] = (0, react.useState)("");
			const [preview, setPreview] = (0, react.useState)(null);
			const [selected, setSelected] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [selAnchor, setSelAnchor] = (0, react.useState)(null);
			const [menu, setMenu] = (0, react.useState)(null);
			const [renaming, setRenaming] = (0, react.useState)(null);
			const [opError, setOpError] = (0, react.useState)(null);
			const menuRef = (0, react.useRef)(null);
			const panelRootRef = (0, react.useRef)(null);
			const renameCommitGuardRef = (0, react.useRef)(false);
			const gestureRef = (0, react.useRef)(null);
			const [gestureArmed, setGestureArmed] = (0, react.useState)(null);
			const [touchBlocked, setTouchBlocked] = (0, react.useState)(null);
			const [dropTarget, setDropTarget] = (0, react.useState)(null);
			const gestureMenuRelRef = (0, react.useRef)(null);
			const suppressClickRef = (0, react.useRef)(false);
			const clipboard = useClipboard();
			const dirsRef = (0, react.useRef)(dirs);
			dirsRef.current = dirs;
			const previewRef = (0, react.useRef)(preview);
			previewRef.current = preview;
			const previewLoadSeqRef = (0, react.useRef)(0);
			const [mdView, setMdView] = (0, react.useState)(() => getSavedMdView());
			const [htmlView, setHtmlView] = (0, react.useState)(() => getSavedHtmlView());
			const [fontStep, setFontStep] = (0, react.useState)(0);
			const fontScale = [
				.85,
				1,
				1.18,
				1.36,
				1.56
			][Math.min(Math.max(fontStep + 1, 0), 4)] ?? 1;
			const fontDec = () => setFontStep((s) => Math.max(-1, s - 1));
			const fontInc = () => setFontStep((s) => Math.min(3, s + 1));
			const c = useCfg();
			(0, react.useEffect)(() => {
				if (menu === null) return;
				const onDown = (ev) => {
					if (menuRef.current !== null && !menuRef.current.contains(ev.target)) setMenu(null);
				};
				const onKey = (ev) => {
					if (ev.key === "Escape") setMenu(null);
				};
				document.addEventListener("pointerdown", onDown);
				document.addEventListener("keydown", onKey);
				return () => {
					document.removeEventListener("pointerdown", onDown);
					document.removeEventListener("keydown", onKey);
				};
			}, [menu]);
			(0, react.useEffect)(() => {
				setMenu(null);
				setRenaming(null);
			}, [root, tab]);
			(0, react.useEffect)(() => () => {
				const pending = gestureRef.current;
				if (pending !== null) clearTimeout(pending.timer);
			}, []);
			const prevSessionForPanelRef = (0, react.useRef)(sessionId);
			(0, react.useEffect)(() => {
				if (prevSessionForPanelRef.current !== sessionId) {
					prevSessionForPanelRef.current = sessionId;
					dispatchPanel({
						type: "SESSION_CHANGED",
						sessionId,
						root: panelRef.current.root,
						workspaceRoot: cwd ?? effRoot ?? panelRef.current.workspaceRoot
					});
				}
			}, [
				sessionId,
				cwd,
				effRoot,
				dispatchPanel
			]);
			(0, react.useEffect)(() => {
				if (!panelRef.current.followSessionRoot) return;
				const cand = cwd ?? effRoot;
				if (cand !== panelRef.current.root) dispatchPanel({
					type: "FOLLOW_CWD",
					root: cand
				});
			}, [
				cwd,
				effRoot,
				dispatchPanel
			]);
			const prevSessionRootSyncRef = (0, react.useRef)(sessionId);
			(0, react.useEffect)(() => {
				if (prevSessionRootSyncRef.current !== sessionId) {
					prevSessionRootSyncRef.current = sessionId;
					const cand = cwd ?? effRoot;
					if (cand !== null && cand !== void 0) {
						if (panelRef.current.sessionId === sessionId && !panelRef.current.followSessionRoot && !sameRootPath(cand, panelRef.current.root ?? "")) dispatchPanel({
							type: "FOLLOW_CWD",
							root: cand
						});
					}
				}
			}, [
				sessionId,
				cwd,
				effRoot,
				dispatchPanel
			]);
			const loadDir = (0, react.useCallback)(async (r, rel) => {
				setDirs((d) => ({
					...d,
					[rel]: {
						loading: true,
						error: null,
						entries: d[rel]?.entries ?? [],
						truncated: false
					}
				}));
				try {
					const res = await api("list", {
						path: r,
						rel
					});
					if (!res.ok) throw new Error(res.error ?? "unknown");
					setDirs((d) => ({
						...d,
						[rel]: {
							loading: false,
							error: null,
							entries: res.entries ?? [],
							truncated: res.truncated === true
						}
					}));
				} catch (err) {
					setDirs((d) => ({
						...d,
						[rel]: {
							loading: false,
							error: String(err?.message ?? err),
							entries: [],
							truncated: false
						}
					}));
				}
			}, []);
			const expandedRef = (0, react.useRef)(expanded);
			expandedRef.current = expanded;
			const filterRef = (0, react.useRef)(filter);
			filterRef.current = filter;
			const treeScrollRef = (0, react.useRef)(0);
			const previewScrollRef = (0, react.useRef)(0);
			const persistPanelSnapshot = (0, react.useCallback)((snap) => {
				savePreviewTab(snap.sessionId, snap.root, snap.tab);
				if (snap.preview) savePreviewRef(snap.sessionId, snap.preview.root, snap.preview.rel, snap.preview.name, snap.preview.size);
				saveBrowse(snap.sessionId, snap.root, {
					expanded: Object.keys(expandedRef.current).filter((k) => expandedRef.current[k]),
					treeScrollTop: treeScrollRef.current,
					previewScrollTop: previewScrollRef.current,
					filter: filterRef.current
				});
			}, []);
			const loadPreviewPageRef = (0, react.useRef)(async () => false);
			(0, react.useEffect)(() => {
				if (root === null) return;
				const prevSnapshot = snapshotForPersist(panelRef.current);
				const switchedSession = prevSnapshot.sessionId !== sessionId;
				const workspaceRoot = cwd ?? effRoot ?? panelRef.current.workspaceRoot;
				dispatchPanel({
					type: "ROOT_CHANGED",
					sessionId,
					root,
					workspaceRoot
				});
				setDirs({});
				setSelected(/* @__PURE__ */ new Set());
				setSelAnchor(null);
				const restoreRoot = workspaceRoot ?? root;
				const browse = getSavedBrowse(sessionId, restoreRoot);
				const restoredExpanded = {};
				for (const rel of browse.expanded) restoredExpanded[rel] = true;
				setExpanded(restoredExpanded);
				setFilter(browse.filter);
				loadDir(restoreRoot, "");
				for (const rel of browse.expanded) if (rel !== "") loadDir(restoreRoot, rel);
				treeScrollRef.current = browse.treeScrollTop;
				previewScrollRef.current = browse.previewScrollTop;
				const raf = requestAnimationFrame(() => {
					if (treeRef.current) treeRef.current.scrollTop = browse.treeScrollTop;
				});
				loadPreviewPageRef.current = async (entry, page, keepMode) => {
					const seq = ++previewLoadSeqRef.current;
					const currentRoot = panelRef.current.root;
					const tooLarge = (entry.size ?? 0) > WHOLE_MAX;
					const pRoot = rootFromEntryPath(entry.path, entry.rel, null) ?? currentRoot ?? "";
					setPreview((prev) => ({
						entry,
						loading: true,
						data: null,
						error: null,
						page,
						mode: keepMode && prev?.entry.rel === entry.rel ? prev.mode : "preview",
						editContent: keepMode && prev?.entry.rel === entry.rel ? prev.editContent : "",
						dirty: keepMode && prev?.entry.rel === entry.rel ? prev.dirty : false,
						saving: false,
						saveError: null
					}));
					try {
						const res = tooLarge ? await api("peek", {
							root: pRoot,
							rel: entry.rel,
							offset: page * 200,
							limit: 200
						}) : await api("peek", {
							root: pRoot,
							rel: entry.rel,
							whole: true
						});
						if (!res.ok) throw new Error(res.error ?? "unknown");
						if (seq !== previewLoadSeqRef.current) return true;
						setPreview((prev) => ({
							entry,
							loading: false,
							data: res,
							error: null,
							page,
							mode: prev?.entry.rel === entry.rel ? prev.mode : "preview",
							editContent: prev?.entry.rel === entry.rel ? prev.editContent : "",
							dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
							saving: false,
							saveError: null
						}));
						const wantScroll = previewScrollRef.current;
						if (wantScroll > 0) requestAnimationFrame(() => {
							if (previewScrollRef.current !== wantScroll) return;
							const inner = findPreviewScrollHost();
							if (inner) inner.scrollTop = wantScroll;
							previewScrollRef.current = 0;
						});
						return true;
					} catch (err) {
						if (seq !== previewLoadSeqRef.current) return false;
						setPreview((prev) => ({
							entry,
							loading: false,
							data: null,
							error: String(err?.message ?? err),
							page,
							mode: prev?.entry.rel === entry.rel ? prev.mode : "preview",
							editContent: prev?.entry.rel === entry.rel ? prev.editContent : "",
							dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
							saving: false,
							saveError: null
						}));
						return false;
					}
				};
				const pending = getLatestPreviewOpenRequest();
				const decision = decideRootRestore({
					sessionId,
					root: restoreRoot,
					savedTab: getSavedTab(sessionId, restoreRoot),
					savedPreview: getSavedPreview(sessionId, restoreRoot),
					pending,
					handledOpenSeq: panelRef.current.handledOpenSeq,
					currentPreview: switchedSession ? null : panelRef.current.previewRef,
					switchedSession,
					followSessionRoot: panelRef.current.followSessionRoot
				});
				dispatchPanel({
					type: "APPLY_RESTORE",
					tab: decision.tab,
					previewRef: decision.previewRef,
					followSessionRoot: decision.followSessionRoot,
					handledOpenSeq: decision.handledOpenSeq
				});
				if (pending !== null && decision.handledOpenSeq === pending.seq) clearPreviewOpenRequest(pending.seq);
				for (const effect of decision.effects) if (effect.kind === "save-tab") savePreviewTab(effect.sessionId, effect.root, effect.tab);
				else if (effect.kind === "open-pending") loadPreviewPageRef.current(effect.entry, 0);
				else if (effect.kind === "restore-saved") {
					setMdView(getSavedMdView());
					setHtmlView(getSavedHtmlView());
					loadPreviewPageRef.current(effect.entry, 0).then((ok) => {
						if (!ok) {
							dispatchPanel({
								type: "PREVIEW_LOAD_FAILED",
								sessionId,
								root: restoreRoot,
								rel: effect.entry.rel
							});
							savePreviewTab(sessionId, restoreRoot, "files");
							setPreview(null);
						}
					});
				}
				if (decision.previewRef === null && decision.effects.every((e) => e.kind !== "open-pending" && e.kind !== "restore-saved")) setPreview(null);
				setActiveRoot(restoreRoot);
				return () => {
					cancelAnimationFrame(raf);
					const leaving = panelRef.current;
					const sameSessionRoot = leaving.sessionId === prevSnapshot.sessionId && leaving.root === prevSnapshot.root;
					persistPanelSnapshot(sameSessionRoot ? {
						...prevSnapshot,
						tab: leaving.tab,
						preview: leaving.previewRef
					} : prevSnapshot);
					setActiveRoot(null);
				};
			}, [
				root,
				sessionId,
				loadDir,
				dispatchPanel,
				persistPanelSnapshot,
				cwd,
				effRoot
			]);
			const prevHideNoiseRef = (0, react.useRef)(c.hideNoise);
			(0, react.useEffect)(() => {
				if (prevHideNoiseRef.current === c.hideNoise) return;
				prevHideNoiseRef.current = c.hideNoise;
				if (root === null) return;
				loadDir(root, "");
				Object.keys(expandedRef.current).forEach((rel) => {
					if (rel !== "") loadDir(root, rel);
				});
				invalidateFileCache();
			}, [
				c.hideNoise,
				root,
				loadDir
			]);
			const toggle = (rel) => {
				const willExpand = !expanded[rel];
				setExpanded((e) => {
					const n = { ...e };
					if (willExpand) n[rel] = true;
					else delete n[rel];
					return n;
				});
				if (willExpand && root) loadDir(root, rel);
			};
			const refresh = () => {
				if (root === null) return;
				loadDir(root, "");
				Object.keys(expanded).forEach((rel) => {
					if (rel !== "") loadDir(root, rel);
				});
				const cur = previewRef.current;
				if (cur !== null && !(cur.mode === "edit" && cur.dirty)) loadPreviewPageRef.current(cur.entry, cur.page, true);
			};
			const nameFromRel = (rel) => rel.slice(rel.lastIndexOf("/") + 1);
			const parentFromRel = (rel) => {
				const i = rel.lastIndexOf("/");
				return i < 0 ? "" : rel.slice(0, i);
			};
			const opErrorText = (code) => {
				switch (code) {
					case "target-exists": return tr("ops.err.exists");
					case "into-self": return tr("ops.err.intoSelf");
					case "duplicate-target": return tr("ops.err.duplicate");
					case "bad-name": return tr("ops.err.badName");
					case "bad-rel":
					case "missing-root":
					case "missing-source":
					case "not-directory": return tr("ops.err.invalid");
					default: return tr("ops.fail") + (code ?? "unknown");
				}
			};
			const refreshAfterOp = (0, react.useCallback)((changes = []) => {
				if (root === null) return;
				invalidateFileCache();
				for (const rel of Object.keys(dirsRef.current)) loadDir(root, rel);
				const cur = previewRef.current;
				const hit = changes.find((change) => cur?.entry.rel === change.from);
				if (cur === null || hit === void 0) return;
				const pRoot = rootFromEntryPath(cur.entry.path, cur.entry.rel, root) ?? root;
				const name = nameFromRel(hit.to);
				const entry = {
					...cur.entry,
					rel: hit.to,
					name,
					path: pRoot.replace(/\/+$/, "") + "/" + hit.to
				};
				savePreviewRef(sessionId, pRoot, hit.to, name, cur.entry.size);
				dispatchPanel({
					type: "PREVIEW_REF_SET",
					ref: {
						root: pRoot,
						rel: hit.to,
						name,
						size: cur.entry.size
					}
				});
				loadPreviewPageRef.current(entry, 0);
			}, [
				root,
				loadDir,
				sessionId,
				dispatchPanel
			]);
			const openMenuAt = (ev, target) => {
				ev.preventDefault();
				ev.stopPropagation();
				if (gestureRef.current !== null || suppressClickRef.current) return;
				openMenu(target, ev.clientX, ev.clientY);
			};
			const openMenu = (target, clientX, clientY) => {
				if (target !== null && !selected.has(target.rel)) {
					setSelected(/* @__PURE__ */ new Set([target.rel]));
					setSelAnchor(target.rel);
				}
				const rect = panelRootRef.current?.getBoundingClientRect();
				setOpError(null);
				setMenu({
					x: rect ? Math.max(4, Math.min(clientX - rect.left, Math.max(4, rect.width - 156))) : clientX,
					y: rect ? Math.max(4, Math.min(clientY - rect.top, Math.max(4, rect.height - 176))) : clientY,
					target
				});
			};
			const vibrateArm = () => {
				if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(15);
			};
			const clearGesture = () => {
				const pending = gestureRef.current;
				if (pending !== null) clearTimeout(pending.timer);
				gestureRef.current = null;
				setGestureArmed(null);
				setTouchBlocked(null);
			};
			const finishGestureWithMenu = (pending) => {
				clearTimeout(pending.timer);
				suppressClickRef.current = true;
				gestureMenuRelRef.current = pending.entry.rel;
				gestureRef.current = null;
				setGestureArmed(null);
				setTouchBlocked(null);
				openMenu(pending.entry, pending.x, pending.y);
			};
			const applyGesturePhase = (pending, next) => {
				pending.phase = next;
				if (next === "armed") {
					suppressClickRef.current = true;
					setGestureArmed(pending.entry.rel);
					setTouchBlocked(null);
					vibrateArm();
				} else if (next === "menu") finishGestureWithMenu(pending);
				else if (next === "dragging" || next === "cancelled") {
					if (next === "dragging") suppressClickRef.current = true;
					clearTimeout(pending.timer);
				}
			};
			const onRowTouchStart = (ev, entry) => {
				if (ev.touches.length !== 1) return;
				clearGesture();
				suppressClickRef.current = false;
				gestureMenuRelRef.current = null;
				setTouchBlocked(entry.rel);
				const x = ev.touches[0].clientX;
				const y = ev.touches[0].clientY;
				const pending = {
					start: Date.now(),
					x,
					y,
					dx: 0,
					dy: 0,
					dropRel: null,
					dropType: null,
					dropComposer: false,
					entry,
					phase: "idle",
					timer: 0
				};
				const tick = () => {
					const cur = gestureRef.current;
					if (cur === null) return;
					const next = decideGesture(cur.phase, {
						elapsed: Date.now() - cur.start,
						dx: cur.dx,
						dy: cur.dy
					});
					if (next !== cur.phase) applyGesturePhase(cur, next);
					if (gestureRef.current === cur && cur.phase !== "menu" && cur.phase !== "dragging" && cur.phase !== "cancelled") cur.timer = setTimeout(tick, 50);
				};
				pending.timer = setTimeout(tick, 50);
				gestureRef.current = pending;
			};
			const onRowTouchMove = (ev) => {
				const pending = gestureRef.current;
				if (pending === null || ev.touches.length !== 1) return;
				const touch = ev.touches[0];
				pending.dx = touch.clientX - pending.x;
				pending.dy = touch.clientY - pending.y;
				if (pending.phase === "armed" || pending.phase === "dragging") {
					ev.preventDefault();
					updateTouchDropTarget(touch.clientX, touch.clientY, pending);
				}
				const next = decideGesture(pending.phase, {
					elapsed: Date.now() - pending.start,
					dx: pending.dx,
					dy: pending.dy
				});
				if (next === pending.phase) return;
				applyGesturePhase(pending, next);
			};
			const rowAtPoint = (clientX, clientY) => {
				const panel = panelRootRef.current;
				if (panel === null) return null;
				const el = elementAtPoint(clientX, clientY);
				if (!(el instanceof HTMLElement)) return null;
				const row = el.closest("[data-dshwe-row]");
				return row !== null && panel.contains(row) ? row : null;
			};
			const elementAtPoint = (clientX, clientY) => {
				if (typeof document.elementFromPoint !== "function") return null;
				const el = document.elementFromPoint(clientX, clientY);
				return el instanceof HTMLElement ? el : null;
			};
			const updateTouchDropTarget = (clientX, clientY, pending) => {
				const row = rowAtPoint(clientX, clientY);
				const rel = row?.dataset.dshweRel ?? null;
				const type = row?.dataset.dshweType ?? null;
				const action = rel !== null && type !== null ? decideDrop({
					root,
					rel: pending.entry.rel,
					type: pending.entry.type
				}, rel, type, root) : { kind: "ignore" };
				setDropTarget(action.kind === "move" ? rel : null);
				pending.dropRel = action.kind === "move" ? rel : null;
				pending.dropType = action.kind === "move" ? type : null;
				pending.dropComposer = false;
				if (action.kind !== "move") {
					const el = elementAtPoint(clientX, clientY);
					pending.dropComposer = el instanceof HTMLElement && !!el.closest("[data-composer-card] textarea");
				}
			};
			const onRowTouchEnd = (ev, cancelled = false) => {
				const pending = gestureRef.current;
				clearGesture();
				setDropTarget(null);
				if (pending === null || cancelled) return;
				if (pending.phase !== "armed" && pending.phase !== "dragging") return;
				const touch = ev.changedTouches?.[0];
				if (touch) updateTouchDropTarget(touch.clientX, touch.clientY, pending);
				finishTouchDrop(pending);
			};
			const finishTouchDrop = async (pending) => {
				if (pending.dropRel === null) {
					if (pending.dropComposer) insertMarker(pending.entry);
					return;
				}
				const action = decideDrop({
					root,
					rel: pending.entry.rel,
					type: pending.entry.type
				}, pending.dropRel, pending.dropType ?? "file", root);
				if (action.kind !== "move") return;
				try {
					const res = await api("move", {
						root: action.root,
						sources: [action.source],
						destRel: action.destRel
					});
					if (!res.ok) {
						setOpError(opErrorText(res.error));
						return;
					}
					setSelected(/* @__PURE__ */ new Set());
					setSelAnchor(null);
					refreshAfterOp(res.moved ?? []);
				} catch (err) {
					setOpError(tr("ops.fail") + String(err?.message ?? err));
				}
			};
			const copySelection = (mode) => {
				if (root === null || menu === null) return;
				const rels = menu.target !== null && !selected.has(menu.target.rel) ? [menu.target.rel] : [...selected];
				if (rels.length === 0) return;
				setClipboard({
					root,
					rels,
					mode
				});
				setMenu(null);
			};
			const pasteAt = async () => {
				if (menu === null || root === null) return;
				const clip = getClipboard();
				if (clip === null || !sameRootPath(clip.root, root)) {
					setOpError(tr("ops.err.root"));
					setMenu(null);
					return;
				}
				const target = menu.target;
				const destRel = target === null ? "" : target.type === "directory" ? target.rel : parentFromRel(target.rel);
				const method = clip.mode === "cut" ? "move" : "copy";
				setMenu(null);
				try {
					const res = await api(method, {
						root,
						sources: clip.rels,
						destRel
					});
					if (!res.ok) {
						setOpError(opErrorText(res.error));
						return;
					}
					if (clip.mode === "cut") clearClipboard();
					setSelected(/* @__PURE__ */ new Set());
					setSelAnchor(null);
					refreshAfterOp(clip.mode === "cut" ? res.moved ?? [] : []);
				} catch (err) {
					setOpError(tr("ops.fail") + String(err?.message ?? err));
				}
			};
			const startRename = (entry) => {
				renameCommitGuardRef.current = false;
				setRenaming({
					rel: entry.rel,
					value: entry.name
				});
				setMenu(null);
			};
			const commitRename = async () => {
				const current = renaming;
				if (current === null || root === null || renameCommitGuardRef.current) return;
				renameCommitGuardRef.current = true;
				setRenaming(null);
				const newName = current.value.trim();
				if (newName === "" || newName === nameFromRel(current.rel)) return;
				try {
					const res = await api("rename", {
						root,
						rel: current.rel,
						newName
					});
					if (!res.ok || typeof res.rel !== "string") {
						setOpError(opErrorText(res.error));
						return;
					}
					setSelected(/* @__PURE__ */ new Set());
					setSelAnchor(null);
					refreshAfterOp([{
						from: current.rel,
						to: res.rel
					}]);
				} catch (err) {
					setOpError(tr("ops.fail") + String(err?.message ?? err));
				}
			};
			const deleteSelection = async () => {
				if (root === null || menu === null) return;
				const rels = menu.target !== null && !selected.has(menu.target.rel) ? [menu.target.rel] : [...selected];
				if (rels.length === 0) return;
				if (!window.confirm(tr("ops.confirm.delete", { n: rels.length }))) {
					setMenu(null);
					return;
				}
				setMenu(null);
				try {
					const res = await api("delete", {
						root,
						sources: rels
					});
					if (!res.ok) {
						setOpError(opErrorText(res.error));
						return;
					}
					setSelected(/* @__PURE__ */ new Set());
					setSelAnchor(null);
					const cur = previewRef.current;
					if (cur !== null && (res.deleted ?? []).includes(cur.entry.rel)) {
						dispatchPanel({
							type: "PREVIEW_REF_SET",
							ref: null
						});
						savePreviewRef(sessionId, root, "", "", 0);
					}
					invalidateFileCache();
					for (const rel of Object.keys(dirsRef.current)) loadDir(root, rel);
				} catch (err) {
					setOpError(tr("ops.fail") + String(err?.message ?? err));
				}
			};
			const refPath = (entry) => c.refStyle === "relative" && root === cwd ? displayPath(entry.rel) : displayPath(entry.path);
			/** 生成 @引用 文本:目录带 / 后缀,文件带扩展名 */
			const refAt = (entry) => entry.type === "directory" ? `@${refPath(entry)}/` : `@${refPath(entry)}`;
			const insertMarker = (entry) => {
				getBridge()?.insert(refAt(entry));
			};
			const loadPreviewPage = (0, react.useCallback)(async (entry, page, keepMode = false) => {
				const seq = ++previewLoadSeqRef.current;
				setPreview((prev) => ({
					entry,
					loading: true,
					data: null,
					error: null,
					page,
					mode: keepMode && prev?.entry.rel === entry.rel ? prev.mode : "preview",
					editContent: keepMode && prev?.entry.rel === entry.rel ? prev.editContent : "",
					dirty: keepMode && prev?.entry.rel === entry.rel ? prev.dirty : false,
					saving: false,
					saveError: null
				}));
				try {
					const tooLarge = (entry.size ?? 0) > WHOLE_MAX;
					const pRoot = rootFromEntryPath(entry.path, entry.rel, null) ?? root ?? "";
					const res = tooLarge ? await api("peek", {
						root: pRoot,
						rel: entry.rel,
						offset: page * 200,
						limit: 200
					}) : await api("peek", {
						root: pRoot,
						rel: entry.rel,
						whole: true
					});
					if (!res.ok) throw new Error(res.error ?? "unknown");
					if (seq !== previewLoadSeqRef.current) return;
					setPreview((prev) => ({
						entry,
						loading: false,
						data: res,
						error: null,
						page,
						mode: prev?.entry.rel === entry.rel ? prev.mode : "preview",
						editContent: prev?.entry.rel === entry.rel ? prev.editContent : "",
						dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
						saving: false,
						saveError: null
					}));
					const wantScroll = previewScrollRef.current;
					if (wantScroll > 0) requestAnimationFrame(() => {
						if (previewScrollRef.current !== wantScroll) return;
						const inner = findPreviewScrollHost();
						if (inner) inner.scrollTop = wantScroll;
						previewScrollRef.current = 0;
					});
				} catch (err) {
					if (seq !== previewLoadSeqRef.current) return;
					setPreview((prev) => ({
						entry,
						loading: false,
						data: null,
						error: String(err?.message ?? err),
						page,
						mode: prev?.entry.rel === entry.rel ? prev.mode : "preview",
						editContent: prev?.entry.rel === entry.rel ? prev.editContent : "",
						dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
						saving: false,
						saveError: null
					}));
				}
			}, [root]);
			(0, react.useEffect)(() => {
				loadPreviewPageRef.current = async (entry, page, keepMode) => {
					await loadPreviewPage(entry, page, keepMode);
					return true;
				};
			}, [loadPreviewPage]);
			const previewRoot = preview ? rootFromEntryPath(preview.entry.path, preview.entry.rel, root) : null;
			const openPreview = (entry) => {
				setMdView("rendered");
				saveMdView("rendered");
				setHtmlView("rendered");
				saveHtmlView("rendered");
				const pRoot = rootFromEntryPath(entry.path, entry.rel, root);
				if (pRoot !== null) savePreviewRef(sessionId, pRoot, entry.rel, entry.name, entry.size);
				dispatchPanel({
					type: "OPEN_PREVIEW",
					entry,
					previewRoot: pRoot,
					sessionId,
					root
				});
				savePreviewTab(sessionId, root, "preview");
				previewScrollRef.current = 0;
				loadPreviewPage(entry, 0);
			};
			const handledOpenSeqRef = (0, react.useRef)(panelRef.current.handledOpenSeq);
			(0, react.useEffect)(() => {
				handledOpenSeqRef.current = panelRef.current.handledOpenSeq;
			}, [panelTick]);
			const consumeOpenRequest = (0, react.useCallback)((req) => {
				if (req.seq <= handledOpenSeqRef.current) return;
				if (!previewOpenRequestForSession(req, sessionId)) return;
				dispatchPanel({
					type: "SET_FOLLOW",
					follow: false
				});
				setTab("preview");
				savePreviewTab(sessionId, root, "preview");
				if (root === null || !sameRootPath(req.root, root)) {
					if (root === null || !sameRootPath(req.root, root)) setRoot(req.root);
					return;
				}
				dispatchPanel({
					type: "MARK_HANDLED",
					seq: req.seq
				});
				clearPreviewOpenRequest(req.seq);
				openPreview({
					name: req.name,
					type: "file",
					path: `${root.replace(/\/+$/, "")}/${req.rel}`,
					rel: req.rel,
					size: null
				});
			}, [
				root,
				loadPreviewPage,
				dispatchPanel,
				sessionId
			]);
			(0, react.useEffect)(() => {
				const off = subscribePreviewOpen(consumeOpenRequest);
				const latest = getLatestPreviewOpenRequest();
				if (latest !== null) consumeOpenRequest(latest);
				return off;
			}, [consumeOpenRequest]);
			const previewPrev = () => {
				if (preview && preview.page > 0 && !preview.loading) loadPreviewPage(preview.entry, preview.page - 1);
			};
			const previewNext = () => {
				if (preview && preview.data?.hasMore && !preview.loading) loadPreviewPage(preview.entry, preview.page + 1);
			};
			const insertContent = async () => {
				if (!preview || preview.loading || preview.error || !preview.data || root === null) return;
				const d = preview.data;
				if (d.binary || (d.size ?? 0) > 32768) return;
				const res = await api("peek", {
					root: previewRoot ?? root,
					rel: preview.entry.rel,
					whole: true
				});
				if (!res.ok || res.content == null) return;
				const b = getBridge();
				if (b) b.insert(res.content);
			};
			const enterEditMode = async () => {
				if (!preview || preview.loading || preview.error || !preview.data || root === null) return;
				const d = preview.data;
				let fullContent = d.content ?? "";
				if (d.binary || (d.size ?? 0) > 524288) return;
				if (d.hasMore) {
					const res = await api("peek", {
						root: previewRoot ?? root,
						rel: preview.entry.rel,
						whole: true
					});
					if (!res.ok || res.content == null) return;
					fullContent = res.content;
				}
				setPreview((prev) => prev ? {
					...prev,
					mode: "edit",
					editContent: fullContent,
					dirty: false,
					saveError: null
				} : prev);
			};
			const updateEditContent = (content) => {
				setPreview((prev) => prev ? {
					...prev,
					editContent: content,
					dirty: true
				} : prev);
			};
			const saveFile = async () => {
				if (!preview || !root || preview.mode !== "edit") return;
				setPreview((prev) => prev ? {
					...prev,
					saving: true,
					saveError: null
				} : prev);
				try {
					const res = await api("write", {
						root: previewRoot ?? root,
						rel: preview.entry.rel,
						content: preview.editContent,
						expectedSize: preview.entry.size
					});
					if (!res.ok) {
						if (res.error === "file-changed") setPreview((prev) => prev ? {
							...prev,
							saving: false,
							saveError: tr("edit.save.fail") + "文件已被外部修改"
						} : prev);
						else setPreview((prev) => prev ? {
							...prev,
							saving: false,
							saveError: tr("edit.save.fail") + (res.error ?? "unknown")
						} : prev);
						return;
					}
					setPreview((prev) => prev ? {
						...prev,
						saving: false,
						saveError: null,
						dirty: false,
						mode: "preview",
						entry: {
							...prev.entry,
							size: res.size ?? prev.entry.size
						},
						data: prev.data ? {
							...prev.data,
							content: prev.editContent,
							lineCount: prev.editContent.length === 0 ? 0 : prev.editContent.split("\n").length
						} : prev.data
					} : prev);
					if (root) loadDir(root, "");
				} catch (err) {
					setPreview((prev) => prev ? {
						...prev,
						saving: false,
						saveError: tr("edit.save.fail") + String(err?.message ?? err)
					} : prev);
				}
			};
			const discardEdit = () => {
				if (preview?.dirty && !window.confirm(tr("edit.confirm.discard"))) return;
				setPreview((prev) => prev ? {
					...prev,
					mode: "preview",
					editContent: "",
					dirty: false,
					saveError: null
				} : prev);
			};
			const cancelEdit = () => {
				setPreview((prev) => prev ? {
					...prev,
					mode: "preview",
					editContent: "",
					dirty: false,
					saveError: null
				} : prev);
			};
			const onDragStart = (ev, entry) => {
				const active = gestureRef.current;
				if (gestureMenuRelRef.current === entry.rel || active !== null && (active.phase === "armed" || active.phase === "dragging")) {
					ev.preventDefault();
					return;
				}
				ev.dataTransfer.setData("text/plain", entry.type === "directory" ? entry.name : refAt(entry));
				ev.dataTransfer.setData(MARKER, JSON.stringify({
					root,
					rel: entry.rel,
					name: entry.name,
					type: entry.type
				}));
				ev.dataTransfer.effectAllowed = "copy";
				props.onDraggingChange(entry.type === "directory" ? "dir" : "file");
			};
			const readDropPayload = (ev) => {
				try {
					const raw = ev.dataTransfer.getData(MARKER);
					return raw ? JSON.parse(raw) : null;
				} catch {
					return null;
				}
			};
			const onRowDragOver = (ev, entry) => {
				if (entry.type !== "directory") return;
				if (!Array.from(ev.dataTransfer.types ?? []).includes("application/x-dsh-ws-file")) return;
				ev.preventDefault();
				ev.dataTransfer.dropEffect = "move";
				setDropTarget(entry.rel);
			};
			const onRowDragLeave = (entry) => {
				setDropTarget((cur) => cur === entry.rel ? null : cur);
			};
			const onRowDrop = async (ev, entry) => {
				ev.preventDefault();
				ev.stopPropagation();
				setDropTarget(null);
				props.onDraggingChange(null);
				const action = decideDrop(readDropPayload(ev), entry.rel, entry.type, root);
				if (action.kind !== "move") return;
				try {
					const res = await api("move", {
						root: action.root,
						sources: [action.source],
						destRel: action.destRel
					});
					if (!res.ok) {
						setOpError(opErrorText(res.error));
						return;
					}
					setSelected(/* @__PURE__ */ new Set());
					setSelAnchor(null);
					refreshAfterOp(res.moved ?? []);
				} catch (err) {
					setOpError(tr("ops.fail") + String(err?.message ?? err));
				}
			};
			const addWorkspace = async () => {
				if (!getWorkspacesSvc()) return;
				try {
					const svc = getWorkspacesSvc();
					if (!svc) return;
					const p = await svc.pickDirectory();
					if (!p) return;
					if (!svc) return;
					await svc.create({ path: p });
				} catch (err) {
					console.warn("addWorkspace failed", String(err?.message ?? err));
				}
			};
			const q = filter.trim().toLowerCase();
			const [searchFiles, setSearchFiles] = (0, react.useState)([]);
			(0, react.useEffect)(() => {
				if (q === "" || !root) {
					setSearchFiles([]);
					return;
				}
				let cancelled = false;
				fetchAllFiles(root).then((files) => {
					if (!cancelled) setSearchFiles(files);
				});
				return () => {
					cancelled = true;
				};
			}, [q, root]);
			const collectAllMatches = (out) => {
				for (const f of visibleEntries(searchFiles, c.hideNoise)) if (f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q)) out.push({
					name: f.name,
					type: f.type,
					path: f.path,
					rel: f.rel,
					size: null
				});
			};
			const flatVisible = () => {
				if (q !== "") {
					const hits = [];
					collectAllMatches(hits);
					return hits;
				}
				const out = [];
				const walk = (rel) => {
					const data = dirs[rel];
					if (!data) return;
					for (const entry of visibleEntries(data.entries, c.hideNoise)) {
						out.push(entry);
						if (entry.type === "directory" && expanded[entry.rel]) walk(entry.rel);
					}
				};
				walk("");
				return out;
			};
			const onRowClick = (ev, entry) => {
				if (suppressClickRef.current) {
					suppressClickRef.current = false;
					ev.preventDefault();
					ev.stopPropagation();
					return;
				}
				const isDir = entry.type === "directory";
				if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
					ev.preventDefault();
					if (ev.shiftKey && selAnchor !== null) {
						const list = flatVisible();
						const a = list.findIndex((e) => e.rel === selAnchor);
						const b = list.findIndex((e) => e.rel === entry.rel);
						if (a >= 0 && b >= 0) {
							const [lo, hi] = a < b ? [a, b] : [b, a];
							const range = list.slice(lo, hi + 1).map((e) => e.rel);
							setSelected((prev) => /* @__PURE__ */ new Set([...prev, ...range]));
						}
					} else setSelected((prev) => {
						const n = new Set(prev);
						if (n.has(entry.rel)) n.delete(entry.rel);
						else n.add(entry.rel);
						return n;
					});
					setSelAnchor(entry.rel);
				} else if (isDir) toggle(entry.rel);
				else openPreview(entry);
			};
			const insertSelected = async () => {
				const b = getBridge();
				if (!b) return;
				const rels = new Set(selected);
				const list = flatVisible().filter((e) => rels.has(e.rel));
				const parts = [];
				for (const e of list) parts.push(refAt(e));
				if (parts.length > 0) b.insert(parts.join("\n"));
				setSelected(/* @__PURE__ */ new Set());
				setSelAnchor(null);
			};
			const rowFor = (entry, depth, isExp) => {
				const isDir = entry.type === "directory";
				const isSel = selected.has(entry.rel);
				const isPreviewActive = preview?.entry.rel === entry.rel;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					role: "button",
					tabIndex: 0,
					"data-dshwe-row": "",
					"data-dshwe-rel": entry.rel,
					"data-dshwe-type": entry.type,
					className: C("dshwe-row") + (isDir ? ` ${C("dshwe-row-dir")}` : ` ${C("dshwe-row-file")}`) + (isSel ? ` ${C("dshwe-row-sel")}` : "") + (isPreviewActive ? ` ${C("dshwe-row-active")}` : "") + (gestureArmed === entry.rel ? ` ${C("dshwe-row-armed")}` : "") + (dropTarget === entry.rel ? ` ${C("dshwe-row-drop-target")}` : ""),
					style: gestureArmed === entry.rel ? {
						paddingLeft: 10 + depth * 16,
						touchAction: "none"
					} : { paddingLeft: 10 + depth * 16 },
					onTouchStartCapture: (ev) => {
						if (ev.touches.length === 1) ev.currentTarget.style.touchAction = "none";
					},
					title: isDir ? void 0 : tr("row.tip"),
					draggable: true,
					onDragStart: (ev) => onDragStart(ev, entry),
					onDragOver: (ev) => onRowDragOver(ev, entry),
					onDragLeave: () => onRowDragLeave(entry),
					onDrop: (ev) => {
						onRowDrop(ev, entry);
					},
					onClick: (ev) => onRowClick(ev, entry),
					onContextMenu: (ev) => openMenuAt(ev, entry),
					onTouchStart: (ev) => onRowTouchStart(ev, entry),
					onTouchMove: onRowTouchMove,
					onTouchEnd: onRowTouchEnd,
					onTouchCancel: (ev) => onRowTouchEnd(ev, true),
					onKeyDown: (ev) => {
						if (ev.key === "Enter" || ev.key === " ") {
							ev.preventDefault();
							if (isDir) toggle(entry.rel);
							else openPreview(entry);
						} else if (ev.key === "@" || ev.key === "i") {
							ev.preventDefault();
							insertMarker(entry);
						}
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-chev-slot"),
							children: isDir ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChevronSvg, { open: isExp }) : null
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-share-btn") + (isPreviewActive ? ` ${C("dshwe-share-btn-on")}` : ""),
							title: tr("share.tip"),
							"aria-label": tr("share.tip"),
							onMouseDown: (e) => {
								e.preventDefault();
								e.stopPropagation();
							},
							onClick: (e) => {
								e.stopPropagation();
								insertMarker(entry);
							},
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
								viewBox: "0 0 24 24",
								width: 14,
								height: 14,
								"aria-hidden": "true",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
									d: "M17 7 7 17",
									fill: "none",
									stroke: "currentColor",
									strokeWidth: 2,
									strokeLinecap: "round",
									strokeLinejoin: "round"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
									d: "M17 17H7V7",
									fill: "none",
									stroke: "currentColor",
									strokeWidth: 2,
									strokeLinecap: "round",
									strokeLinejoin: "round"
								})]
							})
						}),
						iconFor(entry, isExp),
						renaming?.rel === entry.rel ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: C("dshwe-rename-input"),
							value: renaming.value,
							autoFocus: true,
							"aria-label": tr("ops.rename"),
							onClick: (ev) => {
								ev.preventDefault();
								ev.stopPropagation();
							},
							onChange: (ev) => setRenaming({
								rel: renaming.rel,
								value: ev.target.value
							}),
							onKeyDown: (ev) => {
								ev.stopPropagation();
								if (ev.key === "Enter") {
									ev.preventDefault();
									commitRename();
								} else if (ev.key === "Escape") {
									ev.preventDefault();
									renameCommitGuardRef.current = true;
									setRenaming(null);
								}
							},
							onBlur: () => {
								if (!renameCommitGuardRef.current) commitRename();
							}
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-name"),
							children: entry.name
						}),
						!isDir && c.showSize && entry.size != null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-size"),
							children: fmtSize(entry.size)
						}) : null,
						!isDir && isPreviewActive ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-row-preview-dot") }) : null
					]
				}, entry.rel);
			};
			const renderTree = (rel, depth) => {
				const data = dirs[rel];
				if (!data) return [];
				const rows = [];
				for (const entry of visibleEntries(data.entries, c.hideNoise)) {
					const isExp = entry.type === "directory" && !!expanded[entry.rel];
					rows.push(rowFor(entry, depth, isExp));
					if (isExp) rows.push(...renderTree(entry.rel, depth + 1));
				}
				const noteKey = (tag) => `${rel}::${tag}`;
				if (data.truncated) rows.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("truncated", { n: data.entries.length })
				}, noteKey("trunc")));
				if (data.loading) rows.push(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("loading")]
				}, noteKey("load")));
				if (data.error) rows.push(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note dshwe-note-err"),
					children: [tr("load.fail"), data.error]
				}, noteKey("err")));
				return rows;
			};
			let body;
			if (q !== "") {
				const hits = [];
				collectAllMatches(hits);
				body = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("hit", { n: hits.length })
				}), hits.length ? hits.map((h) => rowFor(h, 0, false)) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-empty"),
					children: tr("hit.none", { q: filter })
				})] });
			} else if (root === null) body = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-empty"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-empty-ico"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
							viewBox: "0 0 16 16",
							width: 17,
							height: 17,
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
								d: "M2 4h12v9H2z",
								fill: "currentColor"
							})
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: tr("empty.title") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: C("dshwe-addbtn"),
						onClick: () => void addWorkspace(),
						children: tr("empty.add")
					})
				]
			});
			else body = /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: renderTree("", 0) });
			const previewRootRender = previewRoot ?? root;
			const headPath = displayPath(tab === "preview" && preview ? preview.entry.path : root ?? "");
			let pv = null;
			if (preview) {
				const d = preview.data;
				const isEdit = preview.mode === "edit";
				const canInline = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === void 0 && (d.size ?? 0) <= 32768;
				const canEdit = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === void 0 && (d.size ?? 0) <= 524288;
				const metaBits = [];
				if (preview.entry.size != null) metaBits.push(fmtSize(preview.entry.size));
				if (d?.lineCount != null && d.lineCount > 0) metaBits.push(tr("preview.lines", { n: d.lineCount }));
				if (!isEdit && (preview.page > 0 || d?.hasMore === true)) metaBits.push(tr("preview.page", { n: preview.page + 1 }));
				if (isEdit && preview.dirty) metaBits.push(tr("edit.dirty"));
				let contentArea;
				const isMd = isMarkdownFile(preview.entry.name);
				const isHtml = isHtmlFile(preview.entry.name);
				const mdRendered = isMd && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0;
				const htmlRendered = isHtml && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0;
				if (preview.loading) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-spin") }), tr("read")]
				});
				else if (preview.error) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-note dshwe-note-err"),
					children: [tr("read.fail"), preview.error]
				});
				else if (mediaTypeOf(preview.entry.name) !== void 0) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MediaPreview, {
					root: previewRootRender ?? "",
					rel: preview.entry.rel,
					name: preview.entry.name
				});
				else if (d?.binary) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-note"),
					children: tr("binary")
				});
				else if (isEdit) contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
					className: C("dshwe-editor"),
					value: preview.editContent,
					onChange: (e) => updateEditContent(e.target.value),
					spellCheck: false
				});
				else if (mdRendered && mdView === "rendered") contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-md"),
					style: { fontSize: `${fontScale}em` },
					onScroll: (e) => {
						previewScrollRef.current = e.currentTarget.scrollTop;
					},
					children: renderMdBlocks(parseMarkdown(d?.content ?? ""), preview.entry.rel, {
						root: previewRootRender ?? "",
						mdRel: preview.entry.rel
					})
				});
				else if (htmlRendered && htmlView === "rendered") contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("iframe", {
					className: C("dshwe-html"),
					sandbox: "",
					srcDoc: d?.content ?? "",
					title: preview.entry.name,
					referrerPolicy: "no-referrer"
				});
				else contentArea = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					className: C("dshwe-preview-pre"),
					style: { fontSize: `${fontScale}em` },
					onScroll: (e) => {
						previewScrollRef.current = e.currentTarget.scrollTop;
					},
					children: d?.content ?? ""
				});
				pv = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					ref: previewContainerRef,
					className: C("dshwe-preview-tab"),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: C("dshwe-preview-head"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: C("dshwe-preview-name"),
									title: preview.entry.name,
									children: preview.entry.name
								}),
								(() => {
									const pRoot = previewRoot;
									const ws = cwd ?? effRoot;
									return pRoot !== null && ws !== null && !sameRootPath(pRoot, ws) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: C("dshwe-outside-tag"),
										title: displayPath(pRoot),
										children: tr("preview.outside")
									}) : null;
								})(),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: C("dshwe-preview-meta"),
									children: metaBits.join(" · ")
								}),
								isEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									preview.saving ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: C("dshwe-edit-saving"),
										children: tr("edit.saving")
									}) : null,
									preview.saveError ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: C("dshwe-edit-saveerr"),
										children: preview.saveError
									}) : null,
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn"),
										onClick: () => void saveFile(),
										disabled: preview.saving || !preview.dirty,
										children: tr("edit.save")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn"),
										onClick: discardEdit,
										children: tr("edit.discard")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn"),
										style: {
											width: 28,
											padding: 0
										},
										onClick: cancelEdit,
										title: tr("edit.cancel"),
										"aria-label": tr("edit.cancel"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
											viewBox: "0 0 16 16",
											width: 13,
											height: 13,
											"aria-hidden": "true",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
												d: "M4 4l8 8M12 4l-8 8",
												fill: "none",
												stroke: "currentColor",
												strokeWidth: 1.5,
												strokeLinecap: "round"
											})
										})
									})
								] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									(preview.page > 0 || d?.hasMore === true) && !preview.loading ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-pager-btn"),
										disabled: preview.page === 0 || preview.loading,
										onClick: previewPrev,
										title: tr("preview.prev"),
										"aria-label": tr("preview.prev"),
										children: "‹"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-pager-btn"),
										disabled: d?.hasMore !== true || preview.loading,
										onClick: previewNext,
										title: tr("preview.next"),
										"aria-label": tr("preview.next"),
										children: "›"
									})] }) : null,
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-pager-btn"),
										disabled: fontStep <= -1 || preview.loading || htmlRendered && htmlView === "rendered",
										onClick: fontDec,
										title: tr("font.dec"),
										"aria-label": tr("font.dec"),
										children: "A-"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-pager-btn"),
										disabled: fontStep >= 3 || preview.loading || htmlRendered && htmlView === "rendered",
										onClick: fontInc,
										title: tr("font.inc"),
										"aria-label": tr("font.inc"),
										children: "A+"
									}),
									mdRendered ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn") + (mdView === "source" ? ` ${C("dshwe-prevbtn-on")}` : ""),
										onClick: () => {
											const v = mdView === "rendered" ? "source" : "rendered";
											setMdView(v);
											saveMdView(v);
										},
										title: mdView === "rendered" ? tr("md.source.tip") : tr("md.rendered.tip"),
										children: mdView === "rendered" ? tr("md.source") : tr("md.rendered")
									}) : null,
									htmlRendered ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn") + (htmlView === "source" ? ` ${C("dshwe-prevbtn-on")}` : ""),
										onClick: () => {
											const v = htmlView === "rendered" ? "source" : "rendered";
											setHtmlView(v);
											saveHtmlView(v);
										},
										title: htmlView === "rendered" ? tr("html.source.tip") : tr("html.rendered.tip"),
										children: htmlView === "rendered" ? tr("html.source") : tr("html.rendered")
									}) : null,
									canEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-prevbtn"),
										onClick: () => void enterEditMode(),
										children: tr("edit")
									}) : null,
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: C("dshwe-icobtn"),
										onClick: () => {
											setPreview(null);
											dispatchPanel({
												type: "SET_FOLLOW",
												follow: true
											});
											const wsRoot = cwd ?? effRoot;
											if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot);
											setTab("files");
											savePreviewTab(sessionId, wsRoot ?? root, "files");
										},
										title: tr("close.preview"),
										"aria-label": tr("close.preview"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
											viewBox: "0 0 16 16",
											width: 13,
											height: 13,
											"aria-hidden": "true",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
												d: "M4 4l8 8M12 4l-8 8",
												fill: "none",
												stroke: "currentColor",
												strokeWidth: 1.5,
												strokeLinecap: "round"
											})
										})
									})
								] })
							]
						}),
						contentArea,
						!isEdit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: C("dshwe-preview-actions"),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-prevbtn"),
								onClick: () => insertMarker(preview.entry),
								children: tr("btn.ref")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-prevbtn"),
								disabled: !canInline,
								title: canInline ? tr("btn.content.tip") : tr("btn.content.no"),
								onClick: () => void insertContent(),
								children: tr("btn.content")
							})]
						}) : null
					]
				});
			}
			const filesBody = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-filterrow"),
					style: { paddingTop: 12 },
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						className: C("dshwe-filter"),
						type: "text",
						value: filter,
						placeholder: tr("search.ph"),
						onChange: (e) => setFilter(e.target.value)
					}), filter !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: C("dshwe-filter-clear"),
						onClick: () => setFilter(""),
						title: tr("close"),
						"aria-label": tr("close"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
							viewBox: "0 0 16 16",
							width: 12,
							height: 12,
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
								d: "M4 4l8 8M12 4l-8 8",
								fill: "none",
								stroke: "currentColor",
								strokeWidth: 1.5,
								strokeLinecap: "round"
							})
						})
					}) : null]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-hintline"),
					children: tr("hint")
				}),
				opError !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					role: "alert",
					className: C("dshwe-operr"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: opError }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: C("dshwe-filter-clear"),
						onClick: () => setOpError(null),
						title: tr("close"),
						"aria-label": tr("close"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
							viewBox: "0 0 16 16",
							width: 12,
							height: 12,
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
								d: "M4 4l8 8M12 4l-8 8",
								fill: "none",
								stroke: "currentColor",
								strokeWidth: 1.5,
								strokeLinecap: "round"
							})
						})
					})]
				}) : null,
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					ref: treeRef,
					"data-testid": "file-tree",
					className: C("dshwe-tree"),
					onContextMenu: (ev) => openMenuAt(ev, null),
					onScroll: (e) => {
						treeScrollRef.current = e.currentTarget.scrollTop;
					},
					children: body
				}),
				selected.size > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: C("dshwe-selbar"),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: C("dshwe-selbar-count"),
							children: tr("sel.count", { n: selected.size })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: () => void insertSelected(),
							children: tr("sel.insert")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: C("dshwe-prevbtn"),
							onClick: () => {
								setSelected(/* @__PURE__ */ new Set());
								setSelAnchor(null);
							},
							children: tr("sel.clear")
						})
					]
				}) : null
			] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: panelRootRef,
				className: C("dshwe-panel"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-head"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: C("dshwe-head-ico"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 16 16",
									width: 17,
									height: 17,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M2 4h12v9H2z",
										fill: "currentColor"
									})
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: C("dshwe-title"),
								title: headPath || tr("panel.title"),
								children: headPath !== "" ? headPath : tr("panel.title")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-icobtn"),
								onClick: refresh,
								title: tr("refresh"),
								"aria-label": tr("refresh"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 16 16",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M13.5 8a5.5 5.5 0 1 1-1.61-3.89M13.5 1.5v3h-3",
										fill: "none",
										stroke: "currentColor",
										strokeWidth: 1.5,
										strokeLinecap: "round"
									})
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-icobtn"),
								onClick: props.onToggleFullscreen,
								title: props.fullscreen ? tr("fullscreen.off") : tr("fullscreen.on"),
								"aria-label": props.fullscreen ? tr("fullscreen.off") : tr("fullscreen.on"),
								children: props.fullscreen ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 24 24",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3",
										fill: "none",
										stroke: "currentColor",
										strokeWidth: 2,
										strokeLinecap: "round",
										strokeLinejoin: "round"
									})
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 24 24",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
										fill: "none",
										stroke: "currentColor",
										strokeWidth: 2,
										strokeLinecap: "round",
										strokeLinejoin: "round"
									})
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: C("dshwe-closebtn"),
								onClick: closeDrawer,
								title: tr("close"),
								"aria-label": tr("close"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 16 16",
									width: 20,
									height: 20,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M4 4l8 8M12 4l-8 8",
										fill: "none",
										stroke: "currentColor",
										strokeWidth: 2.2,
										strokeLinecap: "round"
									})
								})
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-tabs"),
						role: "tablist",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								role: "tab",
								"aria-selected": tab === "files",
								className: C("dshwe-tab") + (tab === "files" ? ` ${C("dshwe-tab-on")}` : ""),
								onClick: () => {
									dispatchPanel({
										type: "SET_FOLLOW",
										follow: true
									});
									savePreviewTab(sessionId, cwd ?? effRoot ?? root, "files");
									const wsRoot = cwd ?? effRoot;
									if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot);
									setTab("files");
									savePreviewTab(sessionId, wsRoot ?? root, "files");
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TabFolderSvg, {}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: tr("tab.files") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-tab-ind") })
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								role: "tab",
								"aria-selected": tab === "preview",
								className: C("dshwe-tab") + (tab === "preview" ? ` ${C("dshwe-tab-on")}` : ""),
								onClick: () => {
									setTab("preview");
									savePreviewTab(sessionId, root, "preview");
									if (preview === null) {
										const saved = getSavedPreview(sessionId, root);
										const pRoot = saved ? saved.root : root;
										if (saved && pRoot !== null) loadPreviewPage({
											name: saved.name,
											type: "file",
											path: `${pRoot.replace(/\/+$/, "")}/${saved.rel}`,
											rel: saved.rel,
											size: saved.size
										}, 0);
									}
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
										viewBox: "0 0 16 16",
										width: 13,
										height: 13,
										"aria-hidden": "true",
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
											d: "M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
											fill: "none",
											stroke: "currentColor",
											strokeWidth: 1.3,
											strokeLinejoin: "round"
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: tr("tab.preview") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-tab-ind") })
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								role: "tab",
								"aria-selected": tab === "settings",
								className: C("dshwe-tab") + (tab === "settings" ? ` ${C("dshwe-tab-on")}` : ""),
								onClick: () => {
									setTab("settings");
									savePreviewTab(sessionId, root, "settings");
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(GearSvg, {}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: tr("tab.settings") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-tab-ind") })
								]
							})
						]
					}),
					tab === "files" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-body"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: C("dshwe-tree-col"),
							children: filesBody
						})
					}) : tab === "preview" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-tabbody"),
						children: pv ?? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: C("dshwe-empty"),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: C("dshwe-empty-ico"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
									viewBox: "0 0 16 16",
									width: 17,
									height: 17,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
										fill: "none",
										stroke: "currentColor",
										strokeWidth: 1.3,
										strokeLinejoin: "round"
									})
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: tr("preview.empty") })]
						})
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-tabbody"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsView, {
							onChange: setCfg,
							onReset: resetCfg
						})
					}),
					menu !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						ref: menuRef,
						role: "menu",
						className: C("dshwe-menu"),
						style: {
							left: menu.x,
							top: menu.y
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "menuitem",
								disabled: selected.size === 0 && menu.target === null,
								onClick: () => copySelection("copy"),
								children: tr("ops.copy")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "menuitem",
								disabled: selected.size === 0 && menu.target === null,
								onClick: () => copySelection("cut"),
								children: tr("ops.cut")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "menuitem",
								disabled: clipboard === null || root === null || !sameRootPath(clipboard.root, root),
								onClick: () => void pasteAt(),
								children: tr("ops.paste")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "menuitem",
								disabled: menu.target === null,
								onClick: () => {
									if (menu.target !== null) startRename(menu.target);
								},
								children: tr("ops.rename")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "menuitem",
								className: C("dshwe-menu-danger"),
								disabled: selected.size === 0 && menu.target === null,
								onClick: () => void deleteSelection(),
								children: tr("ops.delete")
							})
						]
					}) : null
				]
			});
		}
		// src/client/DrawerRoot.tsx
		function DrawerRoot() {
			const on = useOpen();
			const [shown, setShown] = (0, react.useState)(on);
			const [closing, setClosing] = (0, react.useState)(false);
			const [rect, setRect] = (0, react.useState)({
				top: 48,
				height: 480
			});
			const [manualH, setManualH] = (0, react.useState)(() => loadManualHeight());
			const [manualW, setManualW] = (0, react.useState)(() => loadManualWidth());
			const [dragKind, setDragKind] = (0, react.useState)(null);
			const [fullscreen, setFullscreen] = (0, react.useState)(false);
			const [fullRect, setFullRect] = (0, react.useState)({
				top: 16,
				left: 16,
				width: 640,
				height: 480
			});
			const toggleFullscreen = () => {
				if (!fullscreen) setFullRect(measureFullscreen());
				setFullscreen((v) => !v);
			};
			const c = useCfg();
			(0, react.useEffect)(() => {
				if (on) {
					setClosing(false);
					setShown(false);
					const raf = requestAnimationFrame(() => setShown(true));
					return () => cancelAnimationFrame(raf);
				}
				setShown(false);
				setClosing(true);
				const t = setTimeout(() => setClosing(false), 200);
				return () => clearTimeout(t);
			}, [on]);
			(0, react.useEffect)(() => {
				const onKey = (e) => {
					if (e.key !== "Escape") return;
					let handled = false;
					setFullscreen((v) => {
						if (v) {
							handled = true;
							return false;
						}
						return v;
					});
					if (!handled) closeDrawer();
				};
				document.addEventListener("keydown", onKey);
				return () => document.removeEventListener("keydown", onKey);
			}, []);
			const closeAtRef = (0, react.useRef)(0);
			(0, react.useEffect)(() => {
				if (!on) closeAtRef.current = Date.now();
			}, [on]);
			(0, react.useEffect)(() => {
				if (!on || fullscreen) return;
				const onDown = (e) => {
					const t = e.target instanceof HTMLElement ? e.target : null;
					if (!t) return;
					if (t.closest("[data-dshwe-popup], [data-composer-card], [data-dshwe-toggle]")) return;
					closeDrawer();
				};
				const onDownGuarded = (e) => {
					if ((e.target instanceof HTMLElement ? e.target : null)?.closest("[data-dshwe-toggle]") && Date.now() - closeAtRef.current < 300) return;
					onDown(e);
				};
				document.addEventListener("pointerdown", onDownGuarded, true);
				return () => document.removeEventListener("pointerdown", onDownGuarded, true);
			}, [on, fullscreen]);
			const rectRef = (0, react.useRef)(rect);
			rectRef.current = rect;
			(0, react.useEffect)(() => {
				const update = () => setRect(measurePopup());
				update();
				const observed = /* @__PURE__ */ new Set();
				const ro = new ResizeObserver(update);
				const bind = () => {
					for (const el of Array.from(document.querySelectorAll("[data-slot=\"conversation.composer.bar\"], [data-slot=\"conversation.composer\"], [data-composer-card]"))) if (!observed.has(el)) {
						observed.add(el);
						ro.observe(el);
					}
				};
				bind();
				const mo = new MutationObserver(() => {
					bind();
					update();
				});
				mo.observe(document.body, {
					childList: true,
					subtree: true
				});
				window.addEventListener("resize", update);
				window.visualViewport?.addEventListener("resize", update);
				window.addEventListener("scroll", update, true);
				return () => {
					ro.disconnect();
					mo.disconnect();
					window.removeEventListener("resize", update);
					window.visualViewport?.removeEventListener("resize", update);
					window.removeEventListener("scroll", update, true);
				};
			}, []);
			(0, react.useEffect)(() => {
				if (on) setRect(measurePopup());
			}, [on]);
			const resizeRef = (0, react.useRef)(null);
			const fullscreenRef = (0, react.useRef)(fullscreen);
			fullscreenRef.current = fullscreen;
			const fullRectRef = (0, react.useRef)(fullRect);
			fullRectRef.current = fullRect;
			const applyResizeDelta = (clientX, clientY) => {
				const st = resizeRef.current;
				if (!st) return;
				if (!st.moved) {
					st.moved = true;
					if (st.wasFullscreen) setFullscreen(false);
				}
				const vh = viewportHeight();
				const w = clampPopupWidth(st.startW - (clientX - st.startX), window.innerWidth);
				const h = clampPopupHeight(st.startH + (clientY - st.startY), rectRef.current.top, vh);
				st.curW = w;
				st.curH = h;
				setManualW(w);
				setManualH(h);
				setRect((r) => ({
					...r,
					height: h
				}));
			};
			const endResize = () => {
				if (resizeRef.current?.moved) {
					saveManualWidth(resizeRef.current.curW);
					saveManualHeight(resizeRef.current.curH);
				}
				resizeRef.current = null;
				document.removeEventListener("mousemove", onResizeMove);
				document.removeEventListener("mouseup", endResize);
				document.removeEventListener("touchmove", onResizeTouchMove);
				document.removeEventListener("touchend", endResize);
			};
			const onResizeMove = (ev) => applyResizeDelta(ev.clientX, ev.clientY);
			const onResizeTouchMove = (ev) => {
				if (ev.touches.length > 0) applyResizeDelta(ev.touches[0].clientX, ev.touches[0].clientY);
			};
			const onResizeDown = (e) => {
				e.preventDefault();
				const wasFullscreen = fullscreenRef.current;
				const fr = fullRectRef.current;
				const startW = wasFullscreen ? fr.width : manualW ?? c.width;
				const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height;
				resizeRef.current = {
					startX: e.clientX,
					startY: e.clientY,
					startW,
					startH,
					curW: startW,
					curH: startH,
					moved: false,
					wasFullscreen
				};
				document.addEventListener("mousemove", onResizeMove);
				document.addEventListener("mouseup", endResize);
			};
			const onResizeTouchStart = (e) => {
				if (e.touches.length === 0) return;
				const wasFullscreen = fullscreenRef.current;
				const fr = fullRectRef.current;
				const startW = wasFullscreen ? fr.width : manualW ?? c.width;
				const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height;
				resizeRef.current = {
					startX: e.touches[0].clientX,
					startY: e.touches[0].clientY,
					startW,
					startH,
					curW: startW,
					curH: startH,
					moved: false,
					wasFullscreen
				};
				document.addEventListener("touchmove", onResizeTouchMove, { passive: false });
				document.addEventListener("touchend", endResize);
			};
			const onResizeReset = () => {
				if (fullscreenRef.current) setFullscreen(false);
				setManualH(null);
				saveManualHeight(null);
				setManualW(null);
				saveManualWidth(null);
				setRect(measurePopup());
			};
			const popupH = clampStoredHeight(manualH, rect.top, viewportHeight()) ?? rect.height;
			const popupW = clampStoredWidth(manualW, window.innerWidth) ?? measureDefaultWidth(c.width);
			(0, react.useEffect)(() => {
				const hasMarker = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes("application/x-dsh-ws-file");
				const readPayload = (e) => {
					const raw = e.dataTransfer?.getData("application/x-dsh-ws-file") ?? "";
					try {
						return raw ? JSON.parse(raw) : null;
					} catch {
						return null;
					}
				};
				const onDragOver = (e) => {
					if (!hasMarker(e)) return;
					e.preventDefault();
					if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
				};
				const onDrop = (e) => {
					if (!hasMarker(e)) return;
					const payload = readPayload(e);
					const target = e.target instanceof HTMLElement ? e.target : null;
					const inComposer = !!target?.closest("[data-composer-card] textarea");
					if (!!target?.closest("[data-dshwe-popup]") && !inComposer) {
						setDragKind(null);
						return;
					}
					if (payload?.type === "directory") {
						e.preventDefault();
						e.stopPropagation();
						setDragKind(null);
						const b = getBridge();
						if (b && payload.rel) {
							const root = payload.root ?? getEffectiveRoot();
							const useRel = getCfg().refStyle === "relative" && root !== null && root === getActiveCwd();
							const absPath = root ? `${root.replace(/\/+$/, "")}/${payload.rel}` : payload.rel;
							const p = useRel ? displayPath(payload.rel) : displayPath(absPath);
							b.insert(`@${p}/`);
						} else if (!b) console.warn("[dsh-file-pop] drop: bridge not set, cannot insert directory reference");
						return;
					}
					if (inComposer) {
						setDragKind(null);
						return;
					}
					e.preventDefault();
					e.stopPropagation();
					setDragKind(null);
					const b = getBridge();
					if (b && payload?.rel) {
						const isDir = payload.type === "directory";
						const root = payload.root ?? getEffectiveRoot();
						const useRel = getCfg().refStyle === "relative" && root !== null && root === getActiveCwd();
						const absPath = root ? `${root.replace(/\/+$/, "")}/${payload.rel}` : payload.rel;
						const p = useRel ? displayPath(payload.rel) : displayPath(absPath);
						b.insert(isDir ? `@${p}/` : `@${p}`);
					} else if (!b) console.warn("[dsh-file-pop] drop: bridge not set, cannot insert file reference");
				};
				const onDragEnd = () => setDragKind(null);
				document.addEventListener("dragover", onDragOver, true);
				document.addEventListener("drop", onDrop, true);
				document.addEventListener("dragend", onDragEnd);
				return () => {
					document.removeEventListener("dragover", onDragOver, true);
					document.removeEventListener("drop", onDrop, true);
					document.removeEventListener("dragend", onDragEnd);
				};
			}, []);
			(0, react.useEffect)(() => {
				if (!fullscreen) return;
				const update = () => setFullRect(measureFullscreen());
				update();
				const observed = /* @__PURE__ */ new Set();
				const ro = new ResizeObserver(update);
				const bind = () => {
					for (const el of Array.from(document.querySelectorAll("[data-slot=\"conversation\"], [data-slot=\"conversation.session.header\"], [data-slot=\"conversation.composer.bar\"], [data-slot=\"conversation.composer\"]"))) if (!observed.has(el)) {
						observed.add(el);
						ro.observe(el);
					}
				};
				bind();
				const mo = new MutationObserver(() => {
					bind();
					update();
				});
				mo.observe(document.body, {
					childList: true,
					subtree: true
				});
				window.addEventListener("resize", update);
				window.visualViewport?.addEventListener("resize", update);
				return () => {
					ro.disconnect();
					mo.disconnect();
					window.removeEventListener("resize", update);
					window.visualViewport?.removeEventListener("resize", update);
				};
			}, [fullscreen, on]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: C("dshwe-layer"),
				children: [dragKind !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: C("dshwe-hint"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: C("dshwe-hint-chip"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
							viewBox: "0 0 16 16",
							width: 16,
							height: 16,
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
								d: "M8 3.5v6M5.7 7.2L8 9.5l2.3-2.3M3.5 12.5h9",
								fill: "none",
								stroke: "currentColor",
								strokeWidth: 1.5,
								strokeLinecap: "round",
								strokeLinejoin: "round"
							})
						}), dragKind === "dir" ? tr("drop.hint.dir") : tr("drop.hint")]
					})
				}) : null, on || closing ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					"data-dshwe-popup": "",
					className: C("dshwe-popup") + (shown ? ` ${C("dshwe-popup-on")}` : "") + (fullscreen ? ` ${C("dshwe-popup-full")}` : ""),
					style: fullscreen ? {
						top: fullRect.top,
						left: fullRect.left,
						width: fullRect.width,
						height: fullRect.height
					} : {
						top: rect.top,
						height: popupH,
						width: popupW,
						"--dshwe-base-w": `${popupW}px`
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Panel, {
						onDraggingChange: setDragKind,
						fullscreen,
						onToggleFullscreen: toggleFullscreen
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-resize-corner"),
						onMouseDown: onResizeDown,
						onTouchStart: onResizeTouchStart,
						onDoubleClick: onResizeReset,
						title: tr("resize.tip"),
						role: "separator",
						"aria-orientation": "horizontal",
						"aria-label": tr("resize.tip"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: C("dshwe-resize-corner-bar") })
					})]
				}) : null]
			});
		}
		// src/client/index.tsx
		const inject = [
			"slots",
			"locale",
			"sidebarRightTabs",
			"sidebarRight"
		];
		function apply(ctx) {
			resetExplorerStore();
			syncHostCfg();
			setSidebarRightSvc(ctx.get("sidebarRight") ?? null);
			const slots = ctx.get("slots");
			if (slots === void 0) return;
			setWorkspacesSvc(ctx.get("workspaces") ?? null);
			const locale = ctx.get("locale");
			if (locale !== void 0) try {
				ctx.effect(() => {
					const d1 = locale.register(NS, "zh", DICTS.zh);
					const d2 = locale.register(NS, "en", DICTS.en);
					return () => {
						d1();
						d2();
					};
				});
				rebindLocale(makeLocaleTr(locale.bind(NS)));
			} catch (err) {
				console.warn("locale init failed, fallback zh", String(err));
			}
			try {
				ctx.inject(["sessions"], (scope) => {
					const sessions = scope.sessions;
					if (sessions === void 0) return;
					const update = () => {
						let snap;
						try {
							snap = sessions.list.getSnapshot();
						} catch {
							return;
						}
						const rows = snap.byId ? Object.values(snap.byId) : [];
						const main = rows.find((r) => (r.retainedBy?.mainView ?? 0) > 0);
						const firstId = snap.ids && snap.ids.length > 0 ? snap.ids[0] : void 0;
						const cwd = main?.cwd ?? (firstId !== void 0 && snap.byId !== void 0 ? snap.byId[firstId]?.cwd : void 0) ?? rows[0]?.cwd ?? null;
						const mainId = main !== void 0 ? Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === main) ?? null : firstId ?? null;
						setActiveSessionId(mainId);
						if (snap.byId) {
							let cwdsChanged = false;
							for (const [id, row] of Object.entries(snap.byId)) if (row && typeof row.cwd === "string" && row.cwd !== "") {
								if (setSessionCwd(id, row.cwd)) cwdsChanged = true;
							} else if (row) {
								if (setSessionCwd(id, null)) cwdsChanged = true;
							}
							if (cwdsChanged) notifySessionCwds();
						}
						setActiveCwd(cwd);
						if (getActiveWorkspaceRoot() === null) {
							if (getSessionsCwdRoot() !== cwd) {
								setSessionsCwdRoot(cwd);
								if (cwd !== null) console.info("[dsh-file-pop] auto-discovered workspace root from session:", cwd);
								emitRoot();
							}
						}
					};
					update();
					return sessions.list.subscribe(update);
				});
			} catch {}
			try {
				ctx.inject(["sessions", "conversation"], (scope) => {
					const sessions = scope.sessions;
					const conversation = scope.conversation;
					if (sessions === void 0 || conversation === void 0) return;
					const update = () => {
						const snap = sessions.list.getSnapshot();
						const mainRow = (snap.byId ? Object.values(snap.byId) : []).find((r) => (r.retainedBy?.mainView ?? 0) > 0);
						const currentId = Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === mainRow) ?? (snap.ids && snap.ids.length > 0 ? snap.ids[0] : void 0);
						if (!currentId) return;
						try {
							const actx = sessions.scope(currentId);
							if (actx === void 0) return;
							const inputFace = conversation.input.for(actx);
							const inputActions = inputFace?.actions;
							if (inputActions && (typeof inputActions.insertText === "function" || typeof inputActions.setDraft === "function")) setBridge({ insert(text) {
								if (insertAtCaret(inputActions, text)) return;
								if (typeof inputActions.setDraft !== "function") return;
								let draft = "";
								try {
									const st = inputFace.state?.getSnapshot();
									draft = typeof st?.draft === "string" ? st.draft : "";
								} catch {
									draft = "";
								}
								const sep = draft === "" || draft.endsWith("\n") ? "" : "\n";
								inputActions.setDraft(draft + sep + text);
							} });
						} catch {}
					};
					update();
					return sessions.list.subscribe(update);
				});
			} catch {}
			ctx.inject(["inputTriggers"], (scope) => {
				const triggers = scope.inputTriggers;
				if (triggers === void 0) return;
				console.info("[dsh-file-pop] registering @ trigger source");
				return triggers.registerSource({
					trigger: "@",
					name: "workspace-files",
					order: 10,
					async candidates(_session, req) {
						const root = getEffectiveRoot();
						if (!root) {
							console.debug("[dsh-file-pop] @ candidates: no workspace root available");
							return [];
						}
						const files = await fetchAllFiles(root);
						const q = req.query.toLowerCase();
						const list = q !== "" ? files.filter((f) => f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q)) : files;
						console.debug(`[dsh-file-pop] @ candidates: ${list.length} files from ${root}`);
						return list.slice(0, 50).map((f) => ({
							name: f.name,
							description: f.type === "directory" ? `${f.rel}/` : f.rel
						}));
					},
					onPick(pick) {
						const desc = pick.candidate.description ?? pick.candidate.name;
						const isDir = desc.endsWith("/");
						const rel = isDir ? desc.slice(0, -1) : desc;
						const absPath = getFileCache().files.find((f) => f.rel === rel)?.path ?? rel;
						const root = getEffectiveRoot();
						const p = getCfg().refStyle === "relative" && root !== null && root === getActiveCwd() ? displayPath(rel) : displayPath(absPath);
						console.debug("[dsh-file-pop] @ onPick:", isDir ? `@${p}/` : `@${p}`);
						return { text: isDir ? `@${p}/` : `@${p}` };
					},
					lexicon(_session) {
						const root = getEffectiveRoot();
						const cache = getFileCache();
						if (!root || cache.files.length === 0 || cache.root !== root) return void 0;
						const paths = [];
						for (const f of cache.files) {
							paths.push(f.type === "directory" ? `${f.rel}/` : f.rel);
							if (paths.length >= 500) break;
						}
						return paths;
					}
				});
			});
			ctx.effect(() => slots.inject("conversation.session.header.utilities", () => slots.register({
				name: "conversation.session.header.utilities",
				id: "workspace-explorer-drawer",
				order: 20,
				label: () => tr("drawer.tip")
			}, () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HeaderAction, {}))));
			ctx.effect(() => slots.inject("conversation.hero.options", () => slots.register({
				name: "conversation.hero.options",
				id: "workspace-explorer-drawer",
				order: 20,
				label: () => tr("drawer.tip")
			}, () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HeaderAction, {}))));
			ctx.effect(() => slots.inject("sidebar.footer.action", () => slots.register({
				name: "sidebar.footer.action",
				id: "workspace-explorer"
			}, () => null)));
			ctx.effect(() => slots.inject("shell.overlay", () => slots.register({
				name: "shell.overlay",
				id: "workspace-explorer-panel"
			}, () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DrawerRoot, {}))));
			ctx.effect(() => slots.inject("conversation.input.dock", () => slots.register({
				name: "conversation.input.dock",
				id: "workspace-explorer-bridge"
			}, () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DockBridge, {}))));
			ctx.effect(() => slots.inject("settings.section", () => slots.register({
				name: "settings.section",
				id: "workspace-explorer",
				order: 30,
				label: () => tr("settings.nav")
			}, () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: C("dshwe-setpage"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsView, {
					onChange: setCfg,
					onReset: resetCfg
				})
			}))));
			ctx.effect(() => {
				const style = document.createElement("style");
				style.setAttribute("data-dshwe-takeover-hover-suppress", "");
				style.textContent = "[data-changes-hover-preview]{display:none!important}html.dshwe-takeover-hide-sidebar [data-rightbar-col]{display:none!important}";
				const syncStyle = () => {
					style.disabled = !getCfg().takeover;
					if (!getCfg().takeover) showSidebarColumn();
				};
				syncStyle();
				document.head.appendChild(style);
				const observer = new MutationObserver(() => {
					if (!getCfg().takeover) return;
					try {
						if (isOwnTab(getSidebarRightSvc()?.active?.())) hideSidebarColumn();
						else showSidebarColumn();
					} catch {}
				});
				observer.observe(document.documentElement, {
					attributes: true,
					subtree: true,
					attributeFilter: [
						"data-rightbar-open",
						"data-sidebar-right-open",
						"data-rightbar-collapsed"
					]
				});
				const offCfg = subscribeCfg(syncStyle);
				const guard = (e) => {
					if (!getCfg().takeover) return;
					const t = e.target;
					if (t instanceof Element && t.closest("[data-changed-files]") !== null) e.stopPropagation();
				};
				const events = [
					"pointerover",
					"mouseover",
					"focusin"
				];
				events.forEach((name) => document.addEventListener(name, guard, true));
				return () => {
					events.forEach((name) => document.removeEventListener(name, guard, true));
					observer.disconnect();
					offCfg();
					style.remove();
				};
			});
			const tabs = ctx.get("sidebarRightTabs");
			if (tabs !== void 0) {
				const registerOwn = (id, kind, def) => {
					try {
						ctx.effect(() => tabs.register(def(kind)));
						return kind;
					} catch (err) {
						console.warn(`[dsh-file-pop] takeover register for ${id} (kind ${kind}) failed, takeover disabled this run:`, String(err?.message ?? err));
						return null;
					}
				};
				registerOwn(FILE_TAB_ID, FILE_FALLBACK_KIND, (k) => ({
					id: FILE_TAB_ID,
					kind: k,
					multiple: true,
					patterns: ["dsh-resource://file/[\\s\\S]+"],
					priority: "extension",
					canOpen: (address) => getCfg().takeover && (parseSessionFileAddress(address) !== void 0 || parseAbsoluteFileAddress(address) !== void 0 || parseChangesReviewAddress(address) !== void 0),
					title: (address) => basenameOfAddress(address)
				}));
				ctx.effect(() => slots.inject("sidebar.right.pane.tab", () => slots.register({
					name: "sidebar.right.pane.tab",
					key: FILE_TAB_ID,
					id: FILE_TAB_ID
				}, (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileTabBody, { ...props }))));
				registerOwn(REVIEW_TAB_ID, REVIEW_FALLBACK_KIND, (k) => ({
					id: REVIEW_TAB_ID,
					kind: k,
					multiple: true,
					patterns: ["dsh-resource://changes-review/**"],
					priority: "extension",
					canOpen: (address) => getCfg().takeover && parseChangesReviewAddress(address) !== void 0,
					title: (address) => {
						const c = parseChangesReviewAddress(address);
						return c === void 0 ? address : tr("review.title", { turn: c.turn });
					}
				}));
				ctx.effect(() => slots.inject("sidebar.right.pane.tab", () => slots.register({
					name: "sidebar.right.pane.tab",
					key: REVIEW_TAB_ID,
					id: REVIEW_TAB_ID
				}, (props) => {
					const p = props;
					const tabInfo = typeof p.useTabInfo === "function" ? p.useTabInfo() : void 0;
					const coords = parseChangesReviewAddress(tabInfo?.tab.contentId ?? "");
					if (coords === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: C("dshwe-tabpage"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: C("dshwe-note"),
							children: tr("takeover.invalid")
						})
					});
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReviewTabBody, {
						coords,
						navParams: tabInfo?.tab.navigation?.params,
						revision: tabInfo?.tab.navigation?.revision ?? 0,
						sessionId: p.sessionId,
						tabActions: tabInfo?.tab.actions
					});
				})));
			}
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
