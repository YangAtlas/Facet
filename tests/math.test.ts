import {it,expect} from 'vitest'
import {normalizeMath,renderMath} from '../src/core/math'
it('normalizes math and rejects executable TeX',()=>{expect(normalizeMath('$$\\frac{1}{2}$$')).toBe('\\frac{1}{2}');expect(renderMath('x^2')).toContain('katex');expect(()=>renderMath('\\input{secret}')).toThrow();expect(()=>renderMath('\\unknown')).toThrow()})
