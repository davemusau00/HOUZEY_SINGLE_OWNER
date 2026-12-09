// Pure aggregation wrapper for the existing server billing-policy calculator.
// Never issues charges or infers unpaid rent from lease terms.
const valid=n=>Number.isSafeInteger(n)&&n>=0;
export async function expectedRentOutlook(contexts,{start,next,applicableTerms,calculate,readingsFor}) {
  let expected=0,blocked=0,unknown=0,leases=0,overflow=false, missingRegister=false;
  for(const ctx of contexts){
    if(!ctx.data.units.length){missingRegister=true;continue;}
    const policy=ctx.data.billing?.active??{};
    const readings=await readingsFor(ctx,policy);
    for(const unit of ctx.data.units){
      const groups=applicableTerms(ctx.data,unit,start,next);
      if(!groups.length){if(unit.census?.occupancy==='occupied'||unit.census&&unit.census.occupancy!=='vacant')unknown++;continue;}
      for(const terms of groups){
        try{
          const result=calculate({unit,terms,start,next,policy,readings});
          if(!valid(result.rent)){blocked++;continue;}
          expected+=result.rent;leases++;if(!valid(expected))overflow=true;
        }catch(error){
          // Only expected domain input errors should be converted to incomplete planning coverage.
          if(error?.status===422||error?.status===400||error?.status===409||error?.name==='PilotError'){blocked++;continue;}
          throw error;
        }
      }
    }
  }
  return {expected:overflow?null:expected,blocked,unknown,leases,complete:contexts.length>0&&!blocked&&!unknown&&!overflow&&!missingRegister};
}
