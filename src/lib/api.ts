// API client for the separate Yandex Cloud deployment.
import type { Appointment, Service, Settings } from "./store";
import { API_BASE_URL } from "../config";

const BASE = API_BASE_URL.replace(/\/$/, "");
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status=status; this.code=code; }
}
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  if (!BASE) throw new ApiError(503,"api_not_configured","Новая версия ещё не подключена к API Yandex Cloud.");
  const res=await fetch(BASE+path,{headers:{"Content-Type":"application/json",...(options?.headers||{})},...options});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){const e=(data as {error?:{code?:string;message?:string}}).error;throw new ApiError(res.status,e?.code||"unknown",e?.message||`HTTP ${res.status}`)}
  return data as T;
}
export type PublicSettings=Omit<Settings,"pin">;
export interface Bootstrap{settings:PublicSettings;services:Service[]}
export function fetchBootstrap():Promise<Bootstrap>{return request("/api/bootstrap")}
export interface Slot{time:string;free:boolean}
export function fetchSlots(date:string,durationMin:number):Promise<Slot[]>{return request<{slots:Slot[]}>(`/api/slots?date=${encodeURIComponent(date)}&durationMin=${durationMin}`).then(x=>x.slots)}
export function apiBookAppointment(body:{date:string;time:string;serviceId:string;clientName:string;clientPhone:string;note:string}):Promise<Appointment>{return request<{appointment:Appointment}>("/api/appointments",{method:"POST",body:JSON.stringify(body)}).then(x=>x.appointment)}
export function apiLookupAppointments(phone:string):Promise<Appointment[]>{return request<{appointments:Appointment[]}>("/api/appointments/lookup",{method:"POST",body:JSON.stringify({phone})}).then(x=>x.appointments)}
export function apiCancelAppointment(phone:string,id:string):Promise<void>{return request("/api/appointments/cancel",{method:"POST",body:JSON.stringify({phone,id})}).then(()=>undefined)}
export function apiMasterList(pin:string,from:string,to:string):Promise<Appointment[]>{return request<{appointments:Appointment[]}>("/api/master/appointments/list",{method:"POST",body:JSON.stringify({pin,from,to})}).then(x=>x.appointments)}
export function apiMasterCreate(pin:string,body:{date:string;time:string;serviceId:string;clientName:string;clientPhone:string;note:string;blocked:boolean}):Promise<Appointment>{return request<{appointment:Appointment}>("/api/master/appointments/create",{method:"POST",body:JSON.stringify({pin,...body})}).then(x=>x.appointment)}
export function apiMasterUpdate(pin:string,id:string,patch:Partial<Appointment>):Promise<Appointment>{return request<{appointment:Appointment}>("/api/master/appointments/update",{method:"POST",body:JSON.stringify({pin,id,patch})}).then(x=>x.appointment)}
export function apiMasterDelete(pin:string,id:string):Promise<void>{return request("/api/master/appointments/delete",{method:"POST",body:JSON.stringify({pin,id})}).then(()=>undefined)}
export function apiMasterSaveServices(pin:string,services:Service[]):Promise<Service[]>{return request<{services:Service[]}>("/api/master/services/save",{method:"POST",body:JSON.stringify({pin,services})}).then(x=>x.services)}
export function apiMasterSaveSettings(pin:string,settings:Settings):Promise<void>{return request("/api/master/settings/save",{method:"POST",body:JSON.stringify({pin,settings})}).then(()=>undefined)}

