import { jarvisSocketUrl } from "./serviceUrls.js";
import { voiceLevel } from "./voiceAudio.js";

export class GeminiLiveAudio {
  constructor({
    onEvent,
    onPlayback,
    onClose,
    onError,
  }) {
    this.callbacks = {
      onEvent,
      onPlayback,
      onClose,
      onError,
    };

    this.closed = false;
    this.ready = false;
    this.muted = false;

    this.sources = new Set();
    this.nextTime = 0;

    this.playbackAnalyser = null;
    this.playbackSamples = null;
    this.playbackFrame = null;

    this.mode = "inventory";
    this.analyticsRevision = 0;
    this.analyticsContext = null;
    this.analyticsContextKey = "";

    this.sessionConnected = false;
    this.startSent = false;
  }

  async start(
    language = "si",
    {
      mode = "inventory",
      analyticsContext = null,
    } = {}
  ) {
    try {
      this.mode = mode;

      if (mode === "analytics") {
        this.analyticsContext = analyticsContext;
        this.analyticsContextKey =
          JSON.stringify(analyticsContext);
        this.analyticsRevision = 1;
      }

      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.AudioWorkletNode
      ) {
        throw new Error(
          "Live voice needs microphone access on localhost or HTTPS."
        );
      }

      this.context = new AudioContext();

      await this.context.resume();

      if (this.closed) {
        return;
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });

      if (this.closed) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }

      this.stream = stream;

      await this.context.audioWorklet.addModule(
        new URL(
          "./geminiCapture.worklet.js",
          import.meta.url
        )
      );

      if (this.closed) {
        return;
      }

      this.microphone =
        this.context.createMediaStreamSource(stream);

      this.capture = new AudioWorkletNode(
        this.context,
        "gemini-capture"
      );

      this.silent = this.context.createGain();
      this.silent.gain.value = 0;

      this.microphone.connect(this.capture);
      this.capture.connect(this.silent);
      this.silent.connect(this.context.destination);

      this.socket = new WebSocket(jarvisSocketUrl("/chat/live"));
      this.socket.binaryType = "arraybuffer";

      this.timer = window.setTimeout(() => {
        this.fail(
          "Live voice did not connect. Check the Jarvis server and the allowed frontend origin."
        );
      }, 30000);

      this.socket.onopen = () => {
        this.send({
          type: "start",
          language,
          mode: this.mode,

          ...(this.mode === "analytics"
            ? {
                analytics_context:
                  this.analyticsContext,
                analytics_revision:
                  this.analyticsRevision,
              }
            : {}),
        });

        this.startSent = true;
      };

      this.socket.onerror = () => {
        this.fail(
          "WebSocket connection failed. Check the Python terminal."
        );
      };

      this.socket.onclose = () => {
        if (!this.closed) {
          this.stop(
            "Connection ended. Reconnect to start a new conversation."
          );
        }
      };

      this.socket.onmessage = (event) => {
        if (this.closed) {
          return;
        }

        try {
          if (event.data instanceof ArrayBuffer) {
            this.play(event.data);
            return;
          }

          const message = JSON.parse(event.data);

          if (message.type === "ready") {
            window.clearTimeout(this.timer);
            this.sessionConnected = true;

            if (this.mode === "analytics") {
              if (message.mode !== "analytics") {
                throw new Error(
                  "Update gemini_live.py and analytics_context.py, then restart Python to use the Analytics analyst."
                );
              }

              this.acceptAnalyticsRevision(
                message.analytics_revision
              );

              if (!this.ready) {
                this.waitForAnalyticsContext();
              }
            } else {
              this.ready = true;

              this.capture.port.postMessage({
                enabled: !this.muted,
              });
            }
          } else if (
            message.type === "analytics_context_ready"
          ) {
            this.acceptAnalyticsRevision(
              message.revision
            );
          } else if (
            message.type === "interrupted"
          ) {
            this.clearPlayback();
          } else if (message.type === "error") {
            this.fail(message.text);
            return;
          }

          this.callbacks.onEvent(message);
        } catch (error) {
          this.fail(
            error.message ||
              "Could not process live audio."
          );
        }
      };

      this.capture.port.onmessage = (event) => {
        if (
          this.closed ||
          !this.ready ||
          this.muted
        ) {
          return;
        }

        if (
          this.socket.readyState !== WebSocket.OPEN
        ) {
          return;
        }

        if (this.socket.bufferedAmount > 64000) {
          this.fail(
            "Your connection is too slow for live audio. Please reconnect."
          );
          return;
        }

        this.socket.send(event.data);
      };
    } catch (error) {
      if (!this.closed) {
        this.fail(
          error.name === "NotAllowedError"
            ? "Allow microphone access, then connect again."
            : error.message ||
                "Could not start live voice."
        );
      }
    }
  }

  send(event) {
    if (
      !this.closed &&
      this.socket?.readyState === WebSocket.OPEN
    ) {
      this.socket.send(JSON.stringify(event));
      return true;
    }

    return false;
  }

  waitForAnalyticsContext() {
    window.clearTimeout(this.contextTimer);

    this.contextTimer = window.setTimeout(() => {
      this.fail(
        "The analyst could not sync the current charts. Reconnect and try again."
      );
    }, 10000);
  }

  acceptAnalyticsRevision(revision) {
    if (
      this.mode !== "analytics" ||
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      revision > this.analyticsRevision
    ) {
      throw new Error(
        "Invalid analytics context acknowledgement."
      );
    }

    if (revision !== this.analyticsRevision) {
      return;
    }

    window.clearTimeout(this.contextTimer);

    this.ready = true;

    this.capture?.port.postMessage({
      enabled: !this.muted,
    });
  }

  updateAnalyticsContext(snapshot) {
    if (
      this.closed ||
      this.mode !== "analytics"
    ) {
      return false;
    }

    const key = JSON.stringify(snapshot);

    if (key === this.analyticsContextKey) {
      return true;
    }

    this.analyticsContext = snapshot;
    this.analyticsContextKey = key;
    this.analyticsRevision += 1;

    const wasReady = this.ready;
    this.ready = false;

    this.capture?.port.postMessage({
      enabled: false,
    });

    if (wasReady) {
      this.send({
        type: "audio_end",
      });
    }

    if (this.startSent) {
      this.send({
        type: "analytics_context",
        revision: this.analyticsRevision,
        snapshot,
      });
    }

    if (this.sessionConnected) {
      this.waitForAnalyticsContext();
    }

    this.callbacks.onEvent({
      type: "analytics_context_syncing",
    });

    return true;
  }

  setMuted(muted) {
    this.muted = muted;

    this.stream
      ?.getAudioTracks()
      .forEach((track) => {
        track.enabled = !muted;
      });

    this.capture?.port.postMessage({
      enabled: this.ready && !muted,
    });

    if (muted && this.ready) {
      this.send({
        type: "audio_end",
      });
    }
  }

  play(bytes) {
    if (
      !bytes.byteLength ||
      bytes.byteLength % 2
    ) {
      throw new Error("Invalid reply audio.");
    }

    if (this.context.state !== "running") {
      throw new Error(
        "Audio playback was suspended. End the call and connect again."
      );
    }

    const samples = new DataView(bytes);

    const buffer = this.context.createBuffer(
      1,
      bytes.byteLength / 2,
      24000
    );

    const channel = buffer.getChannelData(0);

    for (let i = 0; i < channel.length; i += 1) {
      channel[i] =
        samples.getInt16(i * 2, true) / 32768;
    }

    const start = Math.max(
      this.nextTime,
      this.context.currentTime + 0.04
    );

    if (start - this.context.currentTime > 30) {
      throw new Error(
        "Voice playback fell behind. Please reconnect."
      );
    }

    if (!this.playbackAnalyser) {
      this.playbackAnalyser =
        this.context.createAnalyser();

      this.playbackAnalyser.fftSize = 1024;

      this.playbackSamples = new Float32Array(
        this.playbackAnalyser.fftSize
      );

      this.playbackAnalyser.connect(
        this.context.destination
      );
    }

    const source =
      this.context.createBufferSource();

    source.buffer = buffer;
    source.connect(this.playbackAnalyser);

    this.nextTime = start + buffer.duration;
    this.sources.add(source);

    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);

      if (!this.sources.size) {
        this.resetPlaybackLevel();

        if (!this.closed) {
          this.callbacks.onPlayback(false);
        }
      }
    };

    try {
      source.start(start);
    } catch (error) {
      source.onended = null;
      source.disconnect();
      this.sources.delete(source);

      if (!this.sources.size) {
        this.resetPlaybackLevel();
      }

      throw error;
    }

    this.startPlaybackMeter();
    this.callbacks.onPlayback(true);
  }

  startPlaybackMeter() {
    if (this.playbackFrame !== null) {
      return;
    }

    const measure = () => {
      this.playbackFrame = null;

      if (
        this.closed ||
        !this.sources.size ||
        !this.playbackAnalyser ||
        this.context.state !== "running"
      ) {
        voiceLevel.current = 0;
        return;
      }

      this.playbackAnalyser.getFloatTimeDomainData(
        this.playbackSamples
      );

      let energy = 0;

      for (const sample of this.playbackSamples) {
        energy += sample * sample;
      }

      const rms = Math.sqrt(
        energy / this.playbackSamples.length
      );

      const target = Math.min(
        1,
        Math.max(0, rms - 0.006) * 8
      );

      voiceLevel.current =
        voiceLevel.current * 0.6 +
        target * 0.4;

      this.playbackFrame =
        requestAnimationFrame(measure);
    };

    this.playbackFrame =
      requestAnimationFrame(measure);
  }

  resetPlaybackLevel() {
    if (this.playbackFrame !== null) {
      cancelAnimationFrame(this.playbackFrame);
      this.playbackFrame = null;
    }

    voiceLevel.current = 0;
  }

  clearPlayback() {
    for (const source of this.sources) {
      source.onended = null;

      try {
        source.stop();
      } catch {
        // It may already have stopped.
      }

      source.disconnect();
    }

    this.sources.clear();
    this.nextTime = 0;
    this.resetPlaybackLevel();

    if (!this.closed) {
      this.callbacks.onPlayback(false);
    }
  }

  fail(message) {
    if (this.closed) {
      return;
    }

    this.callbacks.onError(message);
    this.stop();
  }

  stop(message = "Call ended.") {
    if (this.closed) {
      return;
    }

    this.send({
      type: "stop",
    });

    this.closed = true;
    this.ready = false;

    window.clearTimeout(this.timer);
    window.clearTimeout(this.contextTimer);

    this.clearPlayback();

    this.playbackAnalyser?.disconnect();
    this.playbackAnalyser = null;
    this.playbackSamples = null;

    if (this.capture) {
      this.capture.port.onmessage = null;
    }

    this.capture?.disconnect();
    this.microphone?.disconnect();
    this.silent?.disconnect();

    this.stream?.getTracks().forEach((track) => {
      track.stop();
    });

    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;

      this.socket.close();
    }

    if (
      this.context &&
      this.context.state !== "closed"
    ) {
      this.context.close().catch(() => {});
    }

    this.callbacks.onClose(message);
  }
}