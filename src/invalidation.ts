const signal = 'revision-reads:check:v1';

/** An advisory same-origin signal only. The receiving app chooses how to
 * recheck its own identity, permission and snapshot before issuing a read. */
export function connectReadInvalidation(
  name: string,
  recheck: () => void,
  connect: (name:string) => BroadcastChannel = name => new BroadcastChannel(name),
) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = connect(name);
    channel.onmessage = event => {
      if (channel && event.data === signal) recheck();
    };
  } catch {
    // Private contexts and some file origins cannot create a channel.
    channel?.close();
    channel = undefined;
  }
  return {
    supported: !!channel,
    notify() { channel?.postMessage(signal); },
    close() {
      if (!channel) return;
      channel.onmessage = null;
      channel.close();
      channel = undefined;
    },
  };
}
