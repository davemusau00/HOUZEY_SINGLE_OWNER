import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components.jsx';
import { Reveal } from './forms.jsx';
// Keep the existing forms and validation, replace only the primary interaction in simple mode.
// Hiding a form does not unmount it or discard unsaved fields. Navigation remains governed by the shell.
export function QuickForm({simpleOwner,target,busy,id,label,children}){
  const [open,setOpen]=useState(target===id);
  const fieldsId=useId(),section=useRef(null),focusIntent=useRef(false);
  useEffect(()=>{if(target===id)setOpen(true);},[target,id]);
  useEffect(()=>{if(!simpleOwner||!focusIntent.current)return;focusIntent.current=false;const el=section.current;const node=open?el?.querySelector('[data-quick-fields] input:not([type=hidden]), [data-quick-fields] select, [data-quick-fields] textarea'):el?.querySelector('button');node?.focus();},[open,simpleOwner]);
  if(!simpleOwner)return <Reveal id={id} label={label}>{children}</Reveal>;
  return <section ref={section} id={id} tabIndex={-1} className="simple-quick-form stack-tight">
    <Button type="button" tone={open?'ghost':'primary'} icon={open?'close':'plus'} disabled={busy} aria-expanded={open} aria-controls={fieldsId} onClick={()=>{focusIntent.current=true;setOpen(v=>!v);}}>{open?'Hide form':label}</Button>
    <div id={fieldsId} data-quick-fields hidden={!open}>{children}</div>
  </section>;
}
