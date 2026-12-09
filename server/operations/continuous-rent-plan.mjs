// Read-only adapter against the real HOUZEY billing calculator and collection routing.
import { applicableTerms, billingReadings, calcBill } from './billing-policy.mjs';
import { destinationForDate } from './collections.mjs';
import { planRentOccurrences } from '../../shared/continuous-rent-plan.mjs';
import { requireInput } from '../books/inputs.mjs';
export async function previewRecurringRent(db,ctx,period,asOf) {
  requireInput(['operator','finance'].includes(ctx.member.role),'Financial access required.',403);
  return planRentOccurrences(ctx,period,asOf,{applicableTerms,calculate:calcBill,
    readingsFor:(context,policy,start)=>billingReadings(db,context.id,start,policy),
    destinationFor:(context,lease,unit,due)=>destinationForDate(context.data.collection,lease,unit,context.config.property,due)});
}
