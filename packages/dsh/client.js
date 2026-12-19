window.__ModuleLoader__.load({
  id:'dsh-body-live',factory:require=>{
    const React=require('react'),h=React.createElement
    const base='/api/dsh-body-clocks'
    function PanelPage(){
      const root=React.useRef(null),[error,setError]=React.useState('')
      React.useEffect(()=>{
        let mounted,stopped=false,timer
        const request=async(path,options)=>{
          const result=await fetch(base+path,{cache:'no-store',...options})
          const data=await result.json()
          if(!result.ok||data.ok===false)throw Error(data.error??'身体页面暂时无法读取')
          return data
        }
        import(base+'/ui.mjs').then(({mountBodyPanel})=>{
          if(stopped)return
          mounted=mountBodyPanel(root.current,{read:()=>request('/panel'),owner:data=>request('/owner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),reviewIsland:data=>request('/island-review',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),saveSources:(sources,expectedRevision)=>request('/sources',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sources,expectedRevision})}),save:(patch,expectedRevision)=>request('/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({patch,expectedRevision})}),act:args=>request('/reminder-actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)}),queryAction:args=>request('/reminder-actions/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)})})
          timer=setInterval(()=>mounted?.refresh(),30000)
        }).catch(e=>{if(!stopped)setError(String(e.message??e))})
        return()=>{stopped=true;clearInterval(timer);mounted?.destroy()}
      },[])
      return h('section',{'aria-label':'身体设置',tabIndex:0,style:{
        height:'100%',maxHeight:'100%',minHeight:0,width:'100%',maxWidth:'1100px',
        flex:'1 1 0%',alignSelf:'stretch',boxSizing:'border-box',margin:'0 auto',padding:'24px',
        overflowY:'auto',overflowX:'hidden',overscrollBehavior:'contain',scrollbarGutter:'stable',
      }},[
        error?h('p',{key:'error',role:'alert'},error):null,h('div',{key:'panel',ref:root}),h(BindingControls,{key:'binding'}),
      ])
    }
    function BindingControls(){
      const [session,setSession]=React.useState(''),[result,setResult]=React.useState(''),[busy,setBusy]=React.useState(false)
      React.useEffect(()=>{
        let active=true
        fetch(base+'/panel',{cache:'no-store'}).then(r=>r.json()).then(data=>{if(active)setSession(data.binding?.sessionId??'')}).catch(()=>{})
        return()=>{active=false}
      },[])
      async function change(bind){
        setBusy(true)
        try{
          const r=await fetch('/api/dsh-body-binding/session/change',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session,bind})})
          const value=await r.json()
          if(!r.ok)throw Error(value.message??'绑定未修改')
          setResult(bind?'已绑定选择的会话。':'已解除绑定。')
        }catch(e){setResult(String(e.message??e))}finally{setBusy(false)}
      }
      return h('details',{style:{margin:'24px',padding:'12px',border:'1px solid #8884',borderRadius:'10px'}},[
        h('summary',{key:'summary'},'会话绑定'),
        h('p',{key:'hint'},'输入已打开的会话标识。仅授权绑定的根会话；写入还需要配置允许的代理 ID。'),
        h('label',{key:'field'},['会话标识 ',h('input',{key:'input',value:session,onChange:e=>setSession(e.target.value),maxLength:180})]),
        h('button',{key:'bind',disabled:busy||!session,onClick:()=>change(true)},'绑定'),
        h('button',{key:'unbind',disabled:busy||!session,onClick:()=>change(false)},'解除绑定'),
        h('p',{key:'status',role:'status'},result),
      ])
    }
    const Icon=()=>h('span',{'aria-hidden':true},'◴')
    return {inject:['slots'],apply(ctx){
      // Navigation only: never register a conversation input dock or separate settings page.
      ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'body',inject:()=>({})},PanelPage))
      ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'body',order:8,label:()=> '身体'},Icon))
    }}
  },
})
