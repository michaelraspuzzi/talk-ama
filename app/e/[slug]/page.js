import { Audience } from '@/components/ama';
export default async function Page({ params }) { const { slug } = await params; return <Audience slug={slug} />; }
