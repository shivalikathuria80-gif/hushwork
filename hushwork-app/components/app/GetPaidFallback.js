// The quiet placeholder of the Get Paid page, used by the server while the rows load and by the browser until it knows today's date.
export function GetPaidFallback() {
  return (
    <div aria-busy="true" className="mt-8 space-y-4">
      <p role="status" className="sr-only">Loading your invoices</p>
      <div aria-hidden="true" className="h-24 rounded-3xl border border-line bg-raised" />
      <div aria-hidden="true" className="h-80 rounded-3xl border border-line bg-raised" />
    </div>
  );
}
