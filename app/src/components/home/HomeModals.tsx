import React from "react";
import { Modal } from "react-native";
import { MVPModal } from "@/components/features/MVPModal";
import { QRScanner } from "@/components/features/QRScanner";
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import { InviteModal } from "@/components/features/InviteModal";
import { BroadcastModal } from "@/components/notifications/BroadcastModal";
import { PollsModal } from "@/components/features/polls/PollsModal";
import { MomentsModal } from "@/components/features/moments/MomentsModal";

interface HomeModalsProps {
  showRecap: boolean;
  setShowRecap: (val: boolean) => void;
  scanning: boolean;
  setScanning: (val: boolean) => void;
  handleScan: (data: string) => void;
  eventActions: any;
  activeEvent: any;
  currentUser: any;
  showInvite: boolean;
  setShowInvite: (val: boolean) => void;
  showBroadcast: boolean;
  setShowBroadcast: (val: boolean) => void;
  showPolls?: boolean;
  setShowPolls?: (val: boolean) => void;
  showMoments?: boolean;
  setShowMoments?: (val: boolean) => void;
  canManageEvent?: boolean;
  recapEventName?: string;
  vipName?: string | null;
  vipTitle?: string | null;
  vipFeaturedQuote?: string | null;
}

export function HomeModals({
  showRecap,
  setShowRecap,
  scanning,
  setScanning,
  handleScan,
  eventActions,
  activeEvent,
  currentUser,
  showInvite,
  setShowInvite,
  showBroadcast,
  setShowBroadcast,
  showPolls = false,
  setShowPolls,
  showMoments = false,
  setShowMoments,
  canManageEvent = false,
  recapEventName,
  vipName,
  vipTitle,
  vipFeaturedQuote,
}: HomeModalsProps) {
  return (
    <>
      {/* Round recap (uses Bachelor Party / VIP template when VIP is set) */}
      <MVPModal
        visible={showRecap}
        onClose={() => setShowRecap(false)}
        eventName={recapEventName ?? activeEvent?.name}
        vipName={vipName}
        vipTitle={vipTitle}
        featuredQuote={vipFeaturedQuote}
      />

      {/* QR Scanner Modal */}
      <Modal
        visible={scanning}
        animationType="slide"
        onRequestClose={() => setScanning(false)}
      >
        <QRScanner onScan={handleScan} onClose={() => setScanning(false)} />
      </Modal>

      {/* Start Round / Join Event Prompt */}
      <StartRoundPrompt
        visible={eventActions.showStartRoundPrompt}
        asksForName={eventActions.asksForName}
        pendingAction={eventActions.pendingAction}
        startRoundName={eventActions.startRoundName}
        setStartRoundName={eventActions.setStartRoundName}
        beerPrice={eventActions.beerPrice}
        setBeerPrice={eventActions.setBeerPrice}
        pendingJoinEventName={eventActions.pendingJoinEventName}
        promptSubmitting={eventActions.promptSubmitting}
        onSubmit={eventActions.submitNamePrompt}
        onCancel={() => {
          eventActions.setStartRoundName("");
          eventActions.setBeerPrice("5.00");
          eventActions.setShowStartRoundPrompt(false);
        }}
      />

      <InviteModal
        visible={showInvite}
        onClose={() => setShowInvite(false)}
        eventId={activeEvent?.id || ""}
        eventName={activeEvent?.name || ""}
      />

      {activeEvent && currentUser && (
        <BroadcastModal
          visible={showBroadcast}
          onClose={() => setShowBroadcast(false)}
          eventId={activeEvent.id}
          senderId={currentUser.id}
          eventName={activeEvent.name}
        />
      )}

      {activeEvent && currentUser && setShowPolls && (
        <PollsModal
          visible={showPolls}
          onClose={() => setShowPolls(false)}
          eventId={activeEvent.id}
          currentUserId={currentUser.id}
          canManageEvent={canManageEvent}
        />
      )}

      {activeEvent && currentUser && setShowMoments && (
        <MomentsModal
          visible={showMoments}
          onClose={() => setShowMoments(false)}
          eventId={activeEvent.id}
          eventName={activeEvent.name}
          currentUserId={currentUser.id}
          canManageEvent={canManageEvent}
        />
      )}
    </>
  );
}
