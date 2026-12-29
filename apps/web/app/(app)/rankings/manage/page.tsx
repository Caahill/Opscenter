// Client management moved into Clients (PRD 6.4); old links still work.
import { redirect } from 'next/navigation';

export default function RankingClientManagementPage() {
  redirect('/rankings/clients');
}
