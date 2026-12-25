import type { MouseEvent } from 'react'
import { Link as RouterLink, NavLink as RouterNavLink, useNavigate, type LinkProps, type NavLinkProps } from 'react-router-dom'

import { crossfade } from '../ui/crossfade.ts'

/** 普通的一次点击才接管；新标签页打开、点当前页，都交还给路由和浏览器。 */
function useFade({ to, replace, state, onClick }: Pick<LinkProps, 'to' | 'replace' | 'state' | 'onClick'>) {
  const navigate = useNavigate()
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (event.currentTarget.href === window.location.href) return
    if (crossfade(() => void navigate(to, { replace, state }))) event.preventDefault()
  }
}

/** /study 里的链接：换页时很短地淡出淡入。 */
export function Link(props: LinkProps) {
  const onClick = useFade(props)
  return <RouterLink {...props} onClick={onClick} />
}

export function NavLink(props: NavLinkProps) {
  const onClick = useFade(props)
  return <RouterNavLink {...props} onClick={onClick} />
}
