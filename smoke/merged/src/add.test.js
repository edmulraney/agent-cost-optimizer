import {test,expect} from 'vitest'
import {add} from './add.js'
test('adds two numbers',()=>{expect(add(2,3)).toBe(5)})
test('adds negative numbers',()=>{expect(add(-2,-3)).toBe(-5)})
