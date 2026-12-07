import { MasterApp } from '@/components/ama';
export const metadata = { referrer: 'no-referrer' };
export default async function Page({ params }) { const { slug } = await params; return <MasterApp slug={slug} />; }
