import { describe, it, expect } from 'vitest';
import { signToken } from './security';
describe('token signing',()=>{
  it('requires a sufficiently long JWT secret',()=>{
    process.env.JWT_SECRET='short';
    expect(()=>signToken({id:'1',email:'x@example.com',role:'admin'})).toThrow();
  });
});
