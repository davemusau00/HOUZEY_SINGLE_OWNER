// Owner-managed properties already permit an operator to approve their own expense.
// The combined command records approval, never payment or bank reconciliation.
export function mayApproveOwnExpense(mode,role){return mode==='owner_managed'&&role==='operator';}
export function expenseIntent(mode,role,input){
  if(input.approveNow===undefined||input.approveNow===false)return {status:'review'};
  if(input.approveNow!==true||!mayApproveOwnExpense(mode,role))throw Object.assign(new Error('Only the owner-managed property operator can record an approved expense directly.'),{status:403});
  if(typeof input.approvalNote!=='string'||!input.approvalNote.trim()||input.approvalNote.trim().length>500||/[\x00-\x08\x0b-\x1f\x7f]/.test(input.approvalNote))throw Object.assign(new Error('Enter a short approval and evidence note.'),{status:422});
  return {status:'approved',note:input.approvalNote.trim()};
}
