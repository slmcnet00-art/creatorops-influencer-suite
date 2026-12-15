import { useState } from 'react'
import { LIBRARY_CATEGORIES, referenceCategoryIds } from '../shared/referenceLibrary.js'
import { getAuthenticatedApiHeaders } from './backendSync.js'
export default function SaveReferenceToLibrary({reference}){
 const[category,setCategory]=useState(()=>referenceCategoryIds(reference)[0]||''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 const save=async()=>{setBusy(true);setError('');try{const response=await fetch(`${import.meta.env.VITE_CREATOROPS_API_BASE_URL||''}/references/collections/catalog/${category}/save`,{method:'POST',headers:await getAuthenticatedApiHeaders(),body:JSON.stringify({reference})});const payload=await response.json();if(!response.ok)throw Error(payload.message||'라이브러리에 저장하지 못했습니다.');setMessage('팀 공용 라이브러리에 저장했습니다.')}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <details className="reference-library-save"><summary>라이브러리에 저장</summary><label>업종 카테고리<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">선택</option>{LIBRARY_CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button type="button" disabled={!category||busy} onClick={save}>{busy?'저장 중':'팀 라이브러리에 저장'}</button>{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}</details>
}
