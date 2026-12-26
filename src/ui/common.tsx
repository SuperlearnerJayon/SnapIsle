'use client'
import {useRef,useEffect,type ReactNode,useState} from 'react'
import {Camera,ArrowLeft,BookOpen,Map,TreePalm,X,ImageOff,LoaderCircle} from 'lucide-react'
import Link from 'next/link'
import {preview} from '@/client/api'
export function dateText(date:string){return new Date(date).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})}
export function Photo({src,alt='',className=''}:{src:string,alt?:string,className?:string}){
 const [broken,set]=useState('')
 return broken===src?<span className={'broken '+className} aria-label="照片暂不可见"><ImageOff/></span>:<img onError={()=>set(src)} className={className} alt={alt} src={src}/>
}
export function Top({title,back='/',children}:{title:string,back?:string,children?:ReactNode}){
 return <header className="top"><Link className="circle" href={back} aria-label="返回"><ArrowLeft/></Link><strong>{title}</strong>{children||<span className="topTag">{preview?'本机样例':'拍拍岛'}</span>}</header>
}
export function Nav({active='island'}:{active?:'island'|'map'|'me'}){
 return <nav className="dock"><Link href="/map"><Map/>地图</Link><Link className="shutter" href="/capture" aria-label="拍一下"><Camera strokeWidth={2.2}/></Link><Link href="/me"><BookOpen/>图鉴</Link></nav>
}
export function Sheet({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null)
 const closeRef=useRef(close);closeRef.current=close
 useEffect(()=>{const el=ref.current!;el.showModal();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')closeRef.current()};document.addEventListener('keydown',key);return ()=>{document.removeEventListener('keydown',key);el.close()}},[])
 return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="sheet"><button aria-label="关闭" className="circle close" onClick={close}><X/></button>{children}</div></dialog>
}
export function Loading({error,retry}:{error?:string,retry?:()=>void}){return <div className="status" role="status">{error?<>{error}{retry&&<button className="basic" onClick={retry}>重试</button>}</>:<><LoaderCircle className="spin"/> 正在打开…</>}</div>}
