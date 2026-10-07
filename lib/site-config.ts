export const routes = {
  home: '/',
  // Auth screens are not built yet; these point to in-page anchors until they exist.
  signIn: '#get-started',
  getStarted: '#get-started',
} as const

export const primaryNav = [
  { label: 'Product', href: '#product' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Safety', href: '#safety' },
] as const
