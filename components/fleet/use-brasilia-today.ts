'use client';
import {useEffect,useState} from 'react';
import {dateKey} from '@/lib/fleet/types';

export function useBrasiliaToday(){
 const [today,setToday]=useState(()=>dateKey());
 useEffect(()=>{
  const update=()=>setToday(dateKey());
  const timer=setInterval(update,60000);
  window.addEventListener('focus',update);
  return()=>{clearInterval(timer);window.removeEventListener('focus',update)};
 },[]);
 return today;
}
