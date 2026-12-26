'use client'
import {useParams} from 'next/navigation'
import {EntityDetail} from '@/features/entity/EntityCard'
export default function Page(){const {entityId}=useParams<{entityId:string}>();return <EntityDetail id={entityId}/> }
