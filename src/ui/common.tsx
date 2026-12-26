'use client'
import {useRef,useEffect,type ReactNode,useState} from 'react'
import {Camera,ArrowLeft,BookOpen,Map,TreePalm,UserRound,X,ImageOff,LoaderCircle} from 'lucide-react'
import Link from 'next/link'
import './navigation.css'
import {preview} from '@/client/api'
export function dateText(date:string){return new Date(date).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})}
export function Photo({src,alt='',className=''}:{src:string,alt?:string,className?:string}){
 const [broken,set]=useState('')
 return broken===src?<span className={'broken '+className} aria-label="照片暂不可见"><ImageOff/></span>:<img onError={()=>set(src)} className={className} alt={alt} src={src}/>
}
export function Top({title,back='/',children}:{title:string,back?:string,children?:ReactNode}){
 return <header className="top"><Link className="circle" href={back} aria-label="返回"><ArrowLeft/></Link><strong>{title}</strong>{children||<span className="topTag">{preview?'本机样例':'拍拍岛'}</span>}</header>
}
const destinations = [
  { id: 'island', href: '/', label: '我的空间', icon: TreePalm },
  { id: 'map', href: '/map', label: '地图', icon: Map },
  { id: 'capture', href: '/capture', label: '拍一拍', icon: Camera },
  { id: 'archive', href: '/archive', label: '档案馆', icon: BookOpen },
  { id: 'me', href: '/me', label: '我的', icon: UserRound },
] as const

export function Nav({active = 'island'}: {active?: typeof destinations[number]['id']}) {
  return (
    <nav className="dock isleNav" data-floating={active === 'island'} aria-label="主导航">
      {destinations.map(({id, href, label, icon: Icon}) => (
        <Link key={id} href={href} aria-current={active === id ? 'page' : undefined}
          className={id === 'capture' ? 'shutter' : undefined}>
          <span><Icon aria-hidden="true" size={22} /></span>
          {label}
        </Link>
      ))}
    </nav>
  )
}
export function Sheet({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null)
 const closeRef=useRef(close);closeRef.current=close
 useEffect(()=>{const el=ref.current!;el.showModal();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')closeRef.current()};document.addEventListener('keydown',key);return ()=>{document.removeEventListener('keydown',key);el.close()}},[])
 return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="sheet"><button aria-label="关闭" className="circle close" onClick={close}><X/></button>{children}</div></dialog>
}
export function Loading({error,retry}:{error?:string,retry?:()=>void}){return <div className="status" role="status">{error?<>{error}{retry&&<button className="basic" onClick={retry}>重试</button>}</>:<><LoaderCircle className="spin"/> 正在打开…</>}</div>}
