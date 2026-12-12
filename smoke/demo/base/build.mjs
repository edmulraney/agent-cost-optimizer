const {raceSummary}=await import('./src/summary.js')
if(typeof raceSummary!=='function')process.exit(1)
