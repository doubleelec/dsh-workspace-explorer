/**
 * changes-review 对比渲染(从 index.tsx 抽出,治理 Divergent Change):
 * 统一/双列两路共用 hunk 头与容器骨架,行映射分别走 format.diffRows/splitDiffRows。
 */
import type { ChangesDiffLike } from './format';
type TextDiff = Extract<ChangesDiffLike, {
    kind: 'text';
}>;
export declare function DiffHunks(props: {
    diff: TextDiff;
    split: boolean;
    wrap: boolean;
    cls: (k: string) => string;
}): React.ReactNode;
export {};
