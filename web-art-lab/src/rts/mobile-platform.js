// The query flag enables layout previews. Native capabilities always require
// the actual Java bridge, never the flag or a user-agent string alone.
export function androidNativeBridge(host=globalThis.window){
 const bridge=host?.WanxiangAndroidBridge;
 try{return typeof bridge?.getPlatform==='function'&&bridge.getPlatform()==='Android'?bridge:null;}catch{return null;}
}
export function isAndroidClient(host=globalThis.window){
 if(androidNativeBridge(host))return true;
 return new URLSearchParams(host?.location?.search??'').get('platform')==='android';
}
export function isMobileClient(host=globalThis.window){
 return isAndroidClient(host)||!!host?.matchMedia?.('(pointer: coarse)').matches;
}

// MainActivity reserves system-bar/cutout space with root.setPadding before
// sizing the WebView. Do not reserve those same insets again inside its HUD.
// A layout-preview query or user-agent string does not establish that contract.
export function configureViewportSafeArea(document=globalThis.document,host=globalThis.window){
 const owner=androidNativeBridge(host)?'native':'browser';
 if(document?.body)document.body.dataset.safeAreaOwner=owner;
 return owner;
}
