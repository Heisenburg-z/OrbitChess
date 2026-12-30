import React from 'react';
export default function dynamic(load: () => Promise<any>) {
  const Component = React.lazy(async () => { const result = await load(); return { default: result.default ?? result }; });
  return function ClientOnly(props: any) { return <React.Suspense fallback={null}><Component {...props} /></React.Suspense>; };
}
