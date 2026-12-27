import React, {useEffect, useRef, useState} from 'react';
import { validCode } from '../utils/foodBarcode';

// Only the decoded GTIN leaves the phone. Frames are never stored or sent.
export function GroceryScanner({onRead,onClose}:{onRead:(code:string)=>void;onClose:()=>void}) {
  const video = useRef<HTMLVideoElement>(null);
  const receive = useRef(onRead);
  receive.current=onRead;
  const [status,setStatus]=useState('Allow camera access, then centre the barcode.');
  useEffect(()=>{
    const element=video.current!;
    let cancelled=false, stream:MediaStream|undefined, controls:{stop:()=>void}|undefined;
    function stop(){
      cancelled=true;
      controls?.stop();
      stream?.getTracks().forEach(t=>t.stop());
      element.srcObject=null;
    }
    function accept(code:string){
      if(!cancelled && validCode(code)){stop();receive.current(code)}
    }
    const onHide=()=>{if(document.hidden) {stop();setStatus('Camera paused. Close and reopen to scan.')}};
    document.addEventListener('visibilitychange',onHide);
    (async()=>{
      try {
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
        if(cancelled)return stop();
        const Detector=(window as any).BarcodeDetector;
        if(Detector){
          try {
            const detector=new Detector({formats:['ean_13','ean_8','upc_a','upc_e']});
            element.srcObject=stream;
            await element.play();
            while(!cancelled) {
              const codes=await detector.detect(element);
              for(const c of codes)accept(c.rawValue);
              if(!cancelled)await new Promise(r=>window.setTimeout(r,220));
            }
            return;
          } catch { /* Some mobile implementations advertise unsupported formats. */ }
        }
        const {BrowserMultiFormatOneDReader}=await import('@zxing/browser');
        if(cancelled)return;
        controls=await new BrowserMultiFormatOneDReader().decodeFromStream(stream,element,(result)=>{
          if(result)accept(result.getText());
        });
        if(cancelled)controls.stop();
      } catch {
        if(!cancelled)setStatus('Camera unavailable. Check permission or type the number instead.');
        stop();
      }
    })();
    return ()=>{document.removeEventListener('visibilitychange',onHide);stop()};
  },[]);
  return <div className="space-y-2">
    <video aria-label="Live barcode scanner" className="w-full rounded-xl bg-black max-h-56" ref={video} muted autoPlay playsInline/>
    <p role="status">{status}</p>
    <button type="button" className="min-h-11 font-semibold underline" onClick={onClose}>Close scanner</button>
  </div>;
}
