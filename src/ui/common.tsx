'use client'
import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import {Camera,ArrowLeft,BookOpen,Map,TreePalm,UserRound,X,ImageOff,LoaderCircle} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import './navigation.css'
export function dateText(date:string){return new Date(date).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})}
export function Photo({src,alt='',className=''}:{src:string,alt?:string,className?:string}){
 const [broken,set]=useState('')
 return broken===src?<span className={'broken '+className} aria-label="照片暂不可见"><ImageOff/></span>:<img onError={()=>set(src)} className={className} alt={alt} src={src}/>
}
/** 用同一张照片的缩略图延伸画面；原图始终按完整比例展示。 */
export function PhotoMat({ thumb }: { thumb: string }) {
  return <span aria-hidden="true" className="photoMat" style={{ backgroundImage: 'url(' + JSON.stringify(thumb) + ')' }} />;
}
export function Top({title,back='/',children}:{title:string,back?:string,children?:ReactNode}){
 return <header className="top"><Link className="circle" href={back} aria-label="返回"><ArrowLeft/></Link><strong>{title}</strong>{children||<span className="topTag">拍拍岛</span>}</header>
}
const destinations = [
  { id: 'island', href: '/', label: '我的空间', icon: TreePalm },
  { id: 'map', href: '/map', label: '地图', icon: Map },
  { id: 'capture', href: '/capture', label: '拍一拍', icon: Camera },
  { id: 'archive', href: '/archive', label: '档案馆', icon: BookOpen },
  { id: 'me', href: '/me', label: '我的', icon: UserRound },
] as const

type Destination = typeof destinations[number]['id']
type DockOrigin = { slot: number }
const LastDock = createContext<RefObject<DockOrigin | null> | null>(null)

// Routes own visibility (e.g. editing an island or taking a picture hides the dock).
// Only the starting point of the next transition survives a route change.
export function NavigationMotion({ children }: { children: ReactNode }) {
  const origin = useRef<DockOrigin | null>(null)
  return <LastDock.Provider value={origin}>{children}</LastDock.Provider>
}

export function Nav({ active = 'island' }: { active?: Destination }) {
  const origin = useContext(LastDock)
  const ref = useRef<HTMLElement>(null)
  const router = useRouter()
  const slot = destinations.findIndex(item => item.id === active)
  // 底栏在整个过渡中都接收点击。快照转场会暂停命中测试，只用于照片展开。
  const departure = useRef<number | undefined>(undefined)
  function leave(id: Destination, href: string) {
    const nav = ref.current!
    clearTimeout(departure.current)
    if (active === id) {
      delete nav.dataset.leaving
      return
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('canvas[data-flying]')) {
      router.push(href)
      return
    }
    nav.dataset.leaving = id
    departure.current = window.setTimeout(() => router.push(href), 130)
  }

  useLayoutEffect(() => {
    const nav = ref.current!
    if (!origin) return
    const from = origin.current
    if (from && from.slot !== slot) {
      nav.style.setProperty('--from-slot', String(from.slot))
      nav.dataset.from = destinations[from.slot].id
    }
    return () => {
      clearTimeout(departure.current)
      origin.current = { slot }
    }
  }, [origin, slot])

  return (
    <nav ref={ref} className="dock isleNav" aria-label="主导航"
      style={{ '--slot': slot } as CSSProperties}>
      <div className="dockSurface">
        <div className="dockTrack">
          <i className="dockMarker" aria-hidden="true" />
          {destinations.map(({id, href, label, icon: Icon}) => (
            <Link key={id} href={href} onNavigate={event => {
              event.preventDefault()
              leave(id, href)
            }} aria-current={active === id ? 'page' : undefined}
              className={id === 'capture' ? 'shutter' : undefined}>
              <span><Icon aria-hidden="true" size={22} /></span>
              {label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  )
}

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="isleSheet" aria-label={title}
      onCancel={event => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onPointerDown={event => { if (event.target === event.currentTarget) close() }}>
      <div className="sheet">
        <button type="button" aria-label="关闭" className="circle close" onClick={close}><X /></button>
        {children}
      </div>
    </dialog>
  )
}
export function Loading({error,retry}:{error?:string,retry?:()=>void}){return <div className="status" role="status">{error?<>{error}{retry&&<button className="basic" onClick={retry}>重试</button>}</>:<><LoaderCircle className="spin"/> 正在打开…</>}</div>}
