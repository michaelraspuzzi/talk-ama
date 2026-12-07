import { SpeakerApp } from '@/components/ama';
export const metadata = { referrer: 'no-referrer' };
export default async function Page({ params }) { const { slug, sid } = await params; return <SpeakerApp slug={slug} sid={sid} />; }
