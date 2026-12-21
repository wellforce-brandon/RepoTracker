import { V2Modal } from "@/components/ui/V2Modal";
import type { PairingCodeSummary } from "@/types/worker-admin";
import { AddMachineModal } from "./AddMachineModal";
import { PairingCodesSection } from "./PairingCodesSection";

export interface MachinesViewModalsProps {
	codesOpen: boolean;
	modalOpen: boolean;
	activeCodes: PairingCodeSummary[];
	inactiveCount: number;
	serverTime: number;
	busy: boolean;
	workerServerUrl: string | null;
	onCloseCodes: () => void;
	onCloseAdd: () => void;
	onCancelCode: (id: string) => void;
	onCreated: () => void;
	onBusyChange: (busy: boolean) => void;
}

export function MachinesViewModals({
	codesOpen,
	modalOpen,
	activeCodes,
	inactiveCount,
	serverTime,
	busy,
	workerServerUrl,
	onCloseCodes,
	onCloseAdd,
	onCancelCode,
	onCreated,
	onBusyChange,
}: MachinesViewModalsProps) {
	return (
		<>
			<V2Modal
				open={codesOpen}
				title="Pairing Codes"
				subtitle={`${activeCodes.length} active, ${inactiveCount} inactive`}
				maxWidthClass="max-w-2xl"
				onClose={onCloseCodes}
			>
				<PairingCodesSection
					activeCodes={activeCodes}
					inactiveCount={inactiveCount}
					serverTime={serverTime}
					busy={busy}
					onCancelCode={onCancelCode}
				/>
			</V2Modal>

			<AddMachineModal
				open={modalOpen}
				workerServerUrl={workerServerUrl}
				onClose={onCloseAdd}
				onCreated={onCreated}
				onBusyChange={onBusyChange}
			/>
		</>
	);
}
