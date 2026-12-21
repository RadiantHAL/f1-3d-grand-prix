export interface VoiceChatStatus {
  enabled: boolean;
  status: string;
}

/**
 * Lightweight teammate voice chat powered by WebRTC audio tracks + BroadcastChannel signaling.
 * Works cleanly with a simple ON/OFF toggle and degrades gracefully if mic access is denied.
 */
export class TeammateVoiceChat {
  public enabled = false;
  public statusText = "Voice Chat OFF";

  private stream: MediaStream | null = null;
  private peer: RTCPeerConnection | null = null;
  private channel: BroadcastChannel | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private activeRoomCode = "";
  private activeUser = "";

  public async toggle(roomCode: string, username: string): Promise<VoiceChatStatus> {
    if (this.enabled) {
      this.disable();
      return { enabled: false, status: this.statusText };
    }
    return this.enable(roomCode, username);
  }

  public async enable(roomCode: string, username: string): Promise<VoiceChatStatus> {
    const cleanCode = (roomCode || "GLOBAL").trim().toUpperCase();
    const cleanUser = (username || "Driver").trim();
    this.disable();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.statusText = "Mic unavailable in this browser";
      return { enabled: false, status: this.statusText };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch {
      this.statusText = "Mic permission denied";
      return { enabled: false, status: this.statusText };
    }

    this.activeRoomCode = cleanCode;
    this.activeUser = cleanUser;
    this.enabled = true;
    this.statusText = `Mic LIVE • ${cleanCode}`;

    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(`f1_voice_${cleanCode}`);
      this.setupPeer(this.channel);
      this.channel.onmessage = (ev) => {
        void this.handleSignal(ev.data as Record<string, unknown>);
      };
      this.channel.postMessage({ type: "voice-join", from: cleanUser });
    }

    return { enabled: true, status: this.statusText };
  }

  public disable(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.peer) {
      this.peer.onicecandidate = null;
      this.peer.ontrack = null;
      this.peer.close();
      this.peer = null;
    }
    if (this.channel) {
      try {
        this.channel.postMessage({ type: "voice-leave", from: this.activeUser });
      } catch {
        // ignore closed channel
      }
      this.channel.close();
      this.channel = null;
    }
    if (this.remoteAudio) {
      this.remoteAudio.srcObject = null;
    }
    this.enabled = false;
    this.statusText = "Voice Chat OFF";
    this.activeRoomCode = "";
    this.activeUser = "";
  }

  private setupPeer(ch: BroadcastChannel): void {
    if (typeof RTCPeerConnection === "undefined") return;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        pc.addTrack(track, this.stream);
      }
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        ch.postMessage({
          type: "voice-ice",
          from: this.activeUser,
          candidate: ev.candidate.toJSON(),
        });
      }
    };
    pc.ontrack = (ev) => {
      if (typeof document === "undefined") return;
      if (!this.remoteAudio) {
        this.remoteAudio = document.createElement("audio");
        this.remoteAudio.autoplay = true;
        this.remoteAudio.style.display = "none";
        document.body.appendChild(this.remoteAudio);
      }
      if (ev.streams[0]) {
        this.remoteAudio.srcObject = ev.streams[0];
        void this.remoteAudio.play().catch(() => {});
        this.statusText = `Connected • ${this.activeRoomCode}`;
      }
    };
    this.peer = pc;
  }

  private async handleSignal(msg: Record<string, unknown> | null): Promise<void> {
    if (!msg || !this.enabled || !this.peer || !this.channel) return;
    if (msg.from === this.activeUser) return;
    try {
      if (msg.type === "voice-join" && this.peer.signalingState === "stable") {
        const offer = await this.peer.createOffer();
        await this.peer.setLocalDescription(offer);
        this.channel.postMessage({ type: "voice-offer", from: this.activeUser, sdp: offer });
      } else if (msg.type === "voice-offer" && msg.sdp) {
        await this.peer.setRemoteDescription(msg.sdp as RTCSessionDescriptionInit);
        const answer = await this.peer.createAnswer();
        await this.peer.setLocalDescription(answer);
        this.channel.postMessage({ type: "voice-answer", from: this.activeUser, sdp: answer });
      } else if (msg.type === "voice-answer" && msg.sdp) {
        await this.peer.setRemoteDescription(msg.sdp as RTCSessionDescriptionInit);
      } else if (msg.type === "voice-ice" && msg.candidate) {
        await this.peer.addIceCandidate(msg.candidate as RTCIceCandidateInit);
      } else if (msg.type === "voice-leave") {
        this.statusText = `Mic LIVE • ${this.activeRoomCode}`;
      }
    } catch {
      // ignore transient negotiation errors
    }
  }
}
