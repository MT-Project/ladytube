import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wyw from '@wyw-in-js/vite'

// :hover の見た目は、マウスのある環境 (@media (hover: hover)) だけにする。
// スマホで触ったあと、次に別の場所を触るまで色が残るのを防ぐ。本体の Linaria と womanlive-ext.css の両方に効く。
// :hover と別のセレクタを並べた規則は、:hover の側だけを囲む。
// ponytail: :hover で出し入れする UI は無い (色・枠・opacity だけ) ことを確かめて入れた。足すときは hover に頼らず、触って開ける作りにする
const hoverMedia = () => ({
  postcssPlugin: 'ladytube-hover-media',
  Rule(rule, { AtRule }) {
    const p = rule.parent
    if (p && p.type === 'atrule' && p.name === 'media' && p.params === '(hover: hover)') return
    const sels = rule.selectors
    const hov = sels.filter((s) => s.includes(':hover'))
    if (!hov.length) return
    const rest = sels.filter((s) => !s.includes(':hover'))
    const media = new AtRule({ name: 'media', params: '(hover: hover)' })
    if (rest.length) {
      const clone = rule.clone({ selectors: hov })
      rule.selectors = rest
      media.append(clone)
      rule.after(media)
    } else {
      rule.replaceWith(media)
      media.append(rule)
    }
  },
})

// https://vitejs.dev/config/
export default defineConfig({
  css: { postcss: { plugins: [hoverMedia()] } },
  plugins: [
    react(),
    wyw({
      displayName: true,
      classNameSlug: '[title]_[hash]',
    }),
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:19190'
    }
  }
})
