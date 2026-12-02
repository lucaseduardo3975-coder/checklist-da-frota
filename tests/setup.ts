import 'fake-indexeddb/auto';
Object.defineProperty(window,'matchMedia',{value:()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent(){return true}})});
Object.defineProperty(globalThis,'ResizeObserver',{value:class{observe(){}unobserve(){}disconnect(){}}});
if(!Element.prototype.scrollIntoView)Element.prototype.scrollIntoView=()=>{};

window.scrollTo=()=>{};
