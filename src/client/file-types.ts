/**
 * 文件类型判定（集中一处，别在各处再写一份后缀表）。
 *
 * 第十四轮（2026-12-11）从 binary-download.tsx 里搬出来：现在侧栏行菜单也要用同一份判定
 * （只给 `.pdf` 显示「在浏览器 PDF 阅读器中打开」），继续放在组件文件里会让 UI 之间互相 import。
 * 这里只放**纯函数**，不引 React、不引宿主原语，产物里可以直接 grep 到函数名。
 */
import { isImageExt } from './image-types.ts'

/** Lowercase extension without its dot; `''` for a path that carries none. */
function extOf(path: string): string {
  const match = /\.([A-Za-z0-9]+)$/u.exec(path)
  return match?.[1]?.toLowerCase() ?? ''
}

/**
 * This path is a PDF.
 *
 * 这也是「在浏览器 PDF 阅读器中打开」那个菜单项的**唯一**显示条件之一（与插件的 PDF
 * 查看器同一份判定，避免两处后缀表走偏）。
 */
export function isPdfPath(path: string): boolean {
  return extOf(path) === 'pdf'
}

/** This path is an image we can show inline (the panel renders an `<img>` for it). */
export function isImagePreviewable(path: string): boolean {
  const ext = extOf(path)
  return ext !== '' && isImageExt(`.${ext}`)
}
