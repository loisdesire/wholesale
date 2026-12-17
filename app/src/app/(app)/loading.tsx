export default function AppLoading() {
  return (
    <div className="flex flex-col gap-5 animate-pulse" aria-busy="true" aria-label="Loading page">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-44 rounded-[10px] bg-[#e9ecf4]" />
          <div className="h-4 w-64 rounded-[8px] bg-[#eef0f6]" />
        </div>
        <div className="h-10 w-28 rounded-[9px] bg-[#e9ecf4]" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card padded h-28 bg-white/70" />
        <div className="card padded h-28 bg-white/70" />
        <div className="card padded h-28 bg-white/70" />
      </div>

      <div className="card padded space-y-3">
        <div className="h-5 w-36 rounded-[8px] bg-[#e9ecf4]" />
        <div className="h-12 w-full rounded-[10px] bg-[#f3f5fa]" />
        <div className="h-12 w-full rounded-[10px] bg-[#f3f5fa]" />
        <div className="h-12 w-full rounded-[10px] bg-[#f3f5fa]" />
      </div>
    </div>
  );
}
