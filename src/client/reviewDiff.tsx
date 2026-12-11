/**
 * changes-review 对比渲染(从 index.tsx 抽出,治理 Divergent Change):
 * 统一/双列两路共用 hunk 头与容器骨架,行映射分别走 format.diffRows/splitDiffRows。
 */
import type { ChangesDiffLike, DiffHunkLike } from './format'
import { diffRows, splitDiffRows } from './format'

type TextDiff = Extract<ChangesDiffLike, { kind: 'text' }>

export function DiffHunks(props: { diff: TextDiff; split: boolean; wrap: boolean; cls: (k: string) => string }): React.ReactNode {
  const { diff, split, wrap, cls: C } = props
  return (
    <>
      {diff.hunks.map((h: DiffHunkLike, hi: number) => (
        <div key={hi} className={C('dshwe-diff-hunk')}>
          <div className={C('dshwe-diff-hunkhead')}>@@ -{h.oldStart},{h.oldLines} +{h.newStart},{h.newLines} @@</div>
          {split
            ? splitDiffRows(h).map((r, ri) => (
                <div key={ri} className={C('dshwe-diff-splitrow')}>
                  <span className={C('dshwe-diff-no')}>{r.left?.no ?? ''}</span>
                  <span className={C('dshwe-diff-cell') + (r.left?.kind === 'del' ? ` ${C('dshwe-diff-del')}` : '')}>{r.left?.text ?? ''}</span>
                  <span className={C('dshwe-diff-no')}>{r.right?.no ?? ''}</span>
                  <span className={C('dshwe-diff-cell') + (r.right?.kind === 'add' ? ` ${C('dshwe-diff-add')}` : '')}>{r.right?.text ?? ''}</span>
                </div>
              ))
            : diffRows(h).map((r, ri) => (
                <div key={ri} className={C('dshwe-diff-row') + (r.kind === 'add' ? ` ${C('dshwe-diff-add')}` : r.kind === 'del' ? ` ${C('dshwe-diff-del')}` : '')}>
                  <span className={C('dshwe-diff-no')}>{r.oldNo ?? ''}</span>
                  <span className={C('dshwe-diff-no')}>{r.newNo ?? ''}</span>
                  <span className={C('dshwe-diff-sign')}>{r.kind === 'add' ? '+' : r.kind === 'del' ? '-' : ' '}</span>
                  <span className={C('dshwe-diff-text') + (wrap ? ` ${C('dshwe-diff-wrap')}` : '')}>{r.text}</span>
                </div>
              ))}
        </div>
      ))}
    </>
  )
}
