import ts from 'typescript'

// Parse local source as data only. Never import or run a user-supplied file.
export function indexSource(text, file='source.ts') {
  const src=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true)
  const line=p=>1+src.getLineAndCharacterOfPosition(p).line
  const items=src.statements.map((s,i)=>{
    const start=s.getStart(src), end=s.end
    const vars=ts.isVariableStatement(s) ? s.declarationList.declarations : []
    const names=vars.length ? vars.map(v=>v.name.getText(src)) : s.name ? [s.name.getText(src)] : []
    const value=vars[0]?.initializer
    const body=ts.isFunctionDeclaration(s) ? s.body :
      value && (ts.isArrowFunction(value)||ts.isFunctionExpression(value)) ? value.body : null
    const code=text.slice(start,end)
    const summary=(body ? text.slice(start,body.getStart(src)).trim()+' {…}' : code).replace(/\s+/g,' ')
    return {id:i+1,names,start,end,code,label:'['+(i+1)+'] L'+line(start)+'–'+line(end-1)+' '+(summary.length>164?summary.slice(0,160)+'…':summary)}
  })
  const outline=items.map(x=>x.label).join('\n')
  function read(ids){
    if(!Array.isArray(ids)||!ids.length||ids.length>items.length||!ids.every(i=>Number.isSafeInteger(i)&&i>0&&i<=items.length)) throw Error('Choose valid declaration IDs from the outline.')
    return [...new Set(ids)].map(i=>items[i-1].code).join('\n')
  }
  return {items,outline,read}
}
