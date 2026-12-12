import {test,expect} from '@playwright/test'
import {add} from '../src/add.js'
test('the page shows the sum',async({page})=>{
 await page.setContent('<p id="sum">'+add(2,3)+'</p>')
 await expect(page.locator('#sum')).toHaveText('5')
})
