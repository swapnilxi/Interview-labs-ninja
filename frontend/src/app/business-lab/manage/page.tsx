import LabManageRoute, { manageMetadata } from '@/modules/labs/common/management/LabManageRoute';
import { labManagementConfig } from '@/modules/labs/common/management/labManagement';

const config = labManagementConfig('business');

export const metadata = manageMetadata(config);

export default function BusinessLabManagePage() {
  return <LabManageRoute config={config} />;
}
