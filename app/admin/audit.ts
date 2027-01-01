import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { AdminPagination } from './pagination';
import type { DateRange } from './report-dates';
import type { Language } from './settings';

type Entry = {id:string;at:string;actor:string;action:string;targetType:string;targetId:string;reason:string};
@Component({selector:'iqra-admin-audit',imports:[AdminPagination],templateUrl:'./audit.html'})
export class AdminAudit {
  readonly language=input.required<Language>();
  readonly dates=input<DateRange|null>(null);
  readonly action=signal('');
  readonly target=signal('');
  readonly actionOptions = [
    ['', 'All actions', 'كل الإجراءات'],
    ['limits.update', 'Limits updated', 'تحديث الحدود'],
    ['switches.update', 'Feature switches updated', 'تحديث مفاتيح التشغيل'],
    ['profile.apply', 'Profile applied', 'تطبيق ملف إعدادات'],
    ['account.state', 'Account status changed', 'تغيير حالة حساب'],
    ['plan', 'Plan changed', 'تعديل باقة'],
    ['coupon', 'Coupon changed', 'تعديل قسيمة'],
    ['team', 'Team changed', 'تعديل الفريق'],
    ['customer.email.reveal', 'Email revealed', 'إظهار البريد'],
  ] as const;
  readonly rows=signal<Entry[]>([]);
  readonly page=signal(1);
  readonly size=signal(10);
  readonly total=signal<number|null>(null);
  readonly busy=signal(false);
  readonly error=signal('');
  private filters={action:'',target:''};
  private request?:AbortController;
  constructor(){
    inject(DestroyRef).onDestroy(()=>this.request?.abort());
    effect(()=>{this.dates();untracked(()=>{this.total.set(null);void this.load(1);});});
  }
  t(en:string,ar:string){return this.language()==='ar'?ar:en;}
  apply(){this.filters={action:this.action().trim(),target:this.target().trim()};this.total.set(null);void this.load(1);}
  reset(){this.action.set('');this.target.set('');this.apply();}
  resize(size:number){this.size.set(size);this.total.set(null);void this.load(1);}
  async load(page:number){
    this.request?.abort();
    const request=new AbortController();this.request=request;this.busy.set(true);this.error.set('');
    try{
      const params=new URLSearchParams({page:String(page),limit:String(this.size())});
      if(this.total()===null)params.set('includeTotal','true');
      const dates=this.dates();
      if(dates){params.set('from',dates.start);params.set('through',dates.end);}
      if(this.filters.action)params.set('action',this.filters.action);
      if(this.filters.target)params.set('targetId',this.filters.target);
      const reply=await fetch('/admin/audit?'+params,{credentials:'same-origin',cache:'no-store',signal:request.signal});
      if(!reply.ok){if(!request.signal.aborted)this.error.set(reply.status===403?this.t('Owner permission required.','يلزم إذن المالك.'):this.t('Audit records are unavailable.','سجل التغييرات غير متاح.'));return;}
      const data=await reply.json() as {items:Entry[];total?:number|null};
      if(request.signal.aborted)return;
      if(typeof data.total==='number')this.total.set(data.total);
      this.rows.set(data.items);this.page.set(page);
    }catch{if(!request.signal.aborted)this.error.set(this.t('Could not load audit records.','تعذّر تحميل سجل التغييرات.'));}
    finally{if(!request.signal.aborted)this.busy.set(false);}
  }
}
