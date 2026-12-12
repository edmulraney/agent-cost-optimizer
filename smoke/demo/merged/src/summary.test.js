import {test,expect} from 'vitest'
import {raceSummary} from './summary.js'
test('summary of runner 7 on course 12',()=>{expect(raceSummary(7,12)).toBe("Gus Farah (SEL04) · Glenholm Trail 30K · 30.0 km · 3:03:04")})
test('summary of runner 120 on course 301',()=>{expect(raceSummary(120,301)).toBe("Tess Quist (HAR03) · Fenwick 5K · 5.0 km · 0:36:54")})
test('summary of runner 333 on course 58',()=>{expect(raceSummary(333,58)).toBe("Milo Hale (QUA06) · Marlow Marathon · 42.2 km · 3:21:32")})
test('an unknown runner is named in the error',()=>{expect(()=>raceSummary(9999,12)).toThrow('Unknown runner 9999')})
test('an unknown course is named in the error',()=>{expect(()=>raceSummary(7,9999)).toThrow('Unknown course 9999')})
