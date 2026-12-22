import { FamilySetup } from '@/ui/parents/guide/FamilySetup';
import type { Metadata } from 'next';
import { configuredMcpOrigin } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { claudeEndpointIssue } from '@/shared/agent/claude-connection';
import { localEdition, type Installation } from '@/ui/parents/guide/content';
import { ParentGuide } from '@/ui/parents/guide/ParentGuide';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Guide des parents' };

function installation(): Installation {
  if (localEdition) return 'local';
  try {
    return claudeEndpointIssue(configuredMcpOrigin() + '/mcp') ? 'unconfigured' : 'hosted';
  } catch (error) {
    if (error instanceof AgentError && error.status === 503) return 'unconfigured';
    throw error;
  }
}

export default function GuidePage() {
  return <ParentGuide setup={<FamilySetup />} installation={installation()} />;
}
