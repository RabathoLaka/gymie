import React,{useEffect,useRef} from 'react';
import L from 'leaflet';
import type {LatLngPoint, GoogleMapLayerMode} from './GoogleRoutesMap';

type Props={
  guidePath:[number,number][]; liveTracePath:[number,number][]; center:LatLngPoint;
  userLocation:LatLngPoint|null; mapLayer:GoogleMapLayerMode; focusNonce:number; tracking:boolean; online:boolean;
};
// Keyless and offline map. A grey trace canvas keeps the saved geometry when tile access drops.
export function RecordedMap({guidePath,liveTracePath,center,userLocation,mapLayer,focusNonce,tracking,online}:Props){
  const root=useRef<HTMLDivElement>(null);
  const instance=useRef<L.Map|null>(null);
  useEffect(()=>{
    const map=L.map(root.current!,{center,zoom:14,scrollWheelZoom:false,zoomControl:false});
    instance.current=map;
    L.control.zoom({position:'bottomleft'}).addTo(map);
    const resize=new ResizeObserver(()=>map.invalidateSize());
    resize.observe(root.current!);
    return ()=>{resize.disconnect();map.remove();instance.current=null};
  },[]);
  useEffect(()=>{
    const map=instance.current!;
    if(!online)return;
    const satellite=mapLayer==='satellite';
    const tiles=L.tileLayer(satellite?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:satellite?'Esri World Imagery':'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:18,
    }).addTo(map);
    return ()=>{tiles.remove()};
  },[mapLayer,online]);
  useEffect(()=>{
    const map=instance.current!;
    const group=L.layerGroup().addTo(map);
    if(guidePath.length>1)L.polyline(guidePath,{color:'#6339cf',weight:4,dashArray:'7 7'}).addTo(group);
    if(liveTracePath.length>1){
      L.polyline(liveTracePath,{color:'#fff',weight:8}).addTo(group);
      L.polyline(liveTracePath,{color:'#1749d1',weight:5}).addTo(group);
    }
    if(userLocation)L.circleMarker(userLocation,{radius:8,color:'#fff',fillColor:'#1749d1',fillOpacity:1,weight:3}).addTo(group);
    if(tracking && userLocation)map.panInside(userLocation,{padding:[70,70],animate:false});
    else if(!tracking&&!userLocation&&(liveTracePath.length>1||guidePath.length>1))map.fitBounds(L.latLngBounds(liveTracePath.length>1?liveTracePath:guidePath),{padding:[30,30],maxZoom:16,animate:false});
    return ()=>{group.remove()};
  },[guidePath,liveTracePath,userLocation,tracking]);
  useEffect(()=>{if(focusNonce)instance.current?.setView(center,16,{animate:false})},[focusNonce]);
  return <div ref={root} aria-label="Route map. Blue shows recorded GPS. Violet dashes show the route guide." className="isolate w-full h-full"/>;
}
