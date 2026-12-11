import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './index.css'
import { Brand, Card, Landing, Login, RequireSeller, Scan, Shop } from './app'

/** Marks every [data-reveal] element with [data-shown] once it scrolls into view.
 *  Also watches for new elements (filters, route changes). Uses an attribute React never sets, so re-renders keep it. */
function useReveal(path: string) {
  useEffect(() => {
    // ?still shows everything at once with no fades: for screenshots, or a slow projector laptop
    if (new URLSearchParams(window.location.search).has('still')) {
      document.documentElement.classList.add('still')
      const all = () => document.querySelectorAll('[data-reveal]').forEach(el => el.setAttribute('data-shown', ''))
      all(); const mo = new MutationObserver(all); mo.observe(document.body, { childList: true, subtree: true })
      return () => mo.disconnect()
    }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.setAttribute('data-shown', ''); io.unobserve(e.target) }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 })
    const scan = (root: ParentNode) => root.querySelectorAll('[data-reveal]:not([data-shown])').forEach(el => io.observe(el))
    scan(document)
    const mo = new MutationObserver(() => scan(document))
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { io.disconnect(); mo.disconnect() }
  }, [path])
}

/** Each route starts at the top and fades in. */
function App() {
  const loc = useLocation()
  useEffect(() => { if (!loc.hash) window.scrollTo(0, 0) }, [loc.pathname, loc.hash])
  useReveal(loc.pathname)
  return (
    <div key={loc.pathname} className="fade-in">
      <Routes location={loc}>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/scan" element={<RequireSeller><Scan /></RequireSeller>} />
        <Route path="/shop" element={<RequireSeller><Shop /></RequireSeller>} />
        <Route path="/c/:cardId" element={<Card />} />
        <Route path="/brand" element={<Brand />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </React.StrictMode>,
)
