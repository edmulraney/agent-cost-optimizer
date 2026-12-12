import {test,expect} from '@playwright/test'
import {raceSummary} from '../src/summary.js'
test('the page shows a race summary',async({page})=>{
 await page.setContent('<p id="summary"></p>')
 await page.locator('#summary').evaluate((el,text)=>{el.textContent=text},raceSummary(7,12))
 await expect(page.locator('#summary')).toHaveText("Gus Farah (SEL04) · Glenholm Trail 30K · 30.0 km · 3:03:04")
})
