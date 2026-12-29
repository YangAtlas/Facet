import type {Assets} from '../src/slides/assets'

export function readImages(file:string,refs:string[]):Promise<Assets>
export function saveImages(file:string,images:Assets):Promise<void>
