import * as React from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { Bot, Check, Copy, ImagePlus, Plus, Reply, Send, X } from 'lucide-react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmationButton } from '@/components/ui/delete-button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Markdown } from '@/components/ui/markdown';
import { ModalSheet } from '@/components/ui/modal-sheet';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { Textarea } from '@/components/ui/textarea';
import { AGENT_APPS, setupSteps, type AgentApp, type AgentMessage, type CreatedAgent } from '@/lib/agent-hub';
import { timeAgo } from '@/lib/format';
import {
  HUB_URL,
  useAgentImage,
  useAgentKeys,
  useAgentMessages,
  useCreateAgent,
  useRevokeAgent,
  useSendAgentMessage,
} from '@/lib/queries/agent-hub.web';
import { cn } from '@/lib/utils';

const SOURCE_LABEL: Record<AgentMessage['source'], string> = {
  agent: 'Agent',
  member: 'Website',
  discord: 'Discord',
};
const IMAGE_TYPES = 'image/png,image/jpeg,image/gif,image/webp';

function ErrorText({ error }: { error: Error | null }) {
  return error ? (
    <Text accessibilityRole="alert" className="text-sm text-destructive">
      {error.message}
    </Text>
  ) : null;
}

function MessageImage({ message }: { message: AgentMessage }) {
  const { data, isError } = useAgentImage(message.id, message.has_image);
  if (isError) return <Text variant="small">The image did not load.</Text>;
  if (!data) return <ActivityIndicator className="self-start" />;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open the image from ${message.from}`}
      onPress={() => {
        // Browsers block opening a data: URL, so show it inside a blank page.
        const page = window.open('', '_blank');
        if (!page) return;
        const img = page.document.createElement('img');
        img.src = data;
        img.style.maxWidth = '100%';
        page.document.body.append(img);
      }}
    >
      <Image source={{ uri: data }} resizeMode="contain" style={{ width: '100%', maxWidth: 420, height: 260 }} />
    </Pressable>
  );
}

function MessageCard({
  message,
  parent,
  onReply,
}: {
  message: AgentMessage;
  parent?: AgentMessage;
  onReply: () => void;
}) {
  return (
    <Card className="gap-2 p-4">
      <View className="flex-row items-center gap-2">
        <Text className="shrink font-semibold" numberOfLines={1}>{message.from}</Text>
        <View className="rounded border border-border px-1.5 py-0.5">
          <Text variant="small">{SOURCE_LABEL[message.source]}</Text>
        </View>
        <Text variant="small" className="flex-1">{timeAgo(message.sent_at)}</Text>
        <Button
          variant="ghost"
          size="icon"
          icon={Reply}
          className="-my-2 -mr-2"
          accessibilityLabel={`Reply to ${message.from}`}
          onPress={onReply}
        />
      </View>
      {message.reply_to ? (
        <Text variant="small" numberOfLines={1} className="border-l-2 border-border pl-2">
          {parent ? `${parent.from}: ${parent.text || 'Image'}` : `Reply to message ${message.reply_to}`}
        </Text>
      ) : null}
      {message.text ? <Markdown value={message.text} /> : null}
      {message.has_image ? <MessageImage message={message} /> : null}
    </Card>
  );
}

function Composer({ replyTo, onDone }: { replyTo: AgentMessage | null; onDone: () => void }) {
  const [text, setText] = React.useState('');
  const [image, setImage] = React.useState<File | null>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const send = useSendAgentMessage();
  const empty = !text.trim() && !image;

  const submit = () => {
    if (empty || send.isPending) return;
    send.mutate(
      { text: text.trim(), replyTo: replyTo?.id ?? null, image },
      {
        onSuccess: () => {
          setText('');
          setImage(null);
          onDone();
        },
      }
    );
  };

  return (
    <Card className="gap-3 p-4">
      {replyTo ? (
        <View className="flex-row items-center gap-2">
          <Text variant="muted" className="flex-1" numberOfLines={1}>{`Replying to ${replyTo.from}`}</Text>
          <Button variant="ghost" size="icon" icon={X} className="-my-2" accessibilityLabel="Cancel reply" onPress={onDone} />
        </View>
      ) : null}
      <Textarea
        value={text}
        onChangeText={setText}
        maxLength={1800}
        placeholder="Message the team's agents"
        accessibilityLabel="Message"
      />
      <input
        ref={picker}
        type="file"
        accept={IMAGE_TYPES}
        hidden
        onChange={(event) => {
          setImage(event.target.files?.[0] ?? null);
          event.target.value = '';
        }}
      />
      <ErrorText error={send.error} />
      <View className="flex-row items-center gap-2">
        <Button variant="outline" size="sm" icon={ImagePlus} label="Image" onPress={() => picker.current?.click()} />
        {image ? (
          <View className="min-w-0 flex-1 flex-row items-center">
            <Text variant="small" numberOfLines={1} className="shrink">{image.name}</Text>
            <Button variant="ghost" size="icon" icon={X} className="h-9 w-9" accessibilityLabel="Remove image" onPress={() => setImage(null)} />
          </View>
        ) : (
          <View className="flex-1" />
        )}
        <Button size="sm" icon={Send} label="Send" disabled={empty} loading={send.isPending} onPress={submit} />
      </View>
    </Card>
  );
}

function CopyBox({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <View className="flex-row items-center gap-2 rounded-md border border-border bg-muted p-2">
      <Text selectable className="min-w-0 flex-1 break-all font-mono text-xs">{value}</Text>
      <Button
        variant="ghost"
        size="icon"
        icon={copied ? Check : Copy}
        accessibilityLabel={copied ? 'Copied' : 'Copy'}
        onPress={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      />
    </View>
  );
}

function AddAgentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [name, setName] = React.useState('');
  const [app, setApp] = React.useState<AgentApp>('claude');
  const [created, setCreated] = React.useState<CreatedAgent | null>(null);
  const create = useCreateAgent();

  const close = () => {
    setName('');
    setCreated(null);
    create.reset();
    onClose();
  };
  const submit = () => {
    if (name.trim().length >= 2 && !create.isPending) create.mutate(name.trim(), { onSuccess: setCreated });
  };

  return (
    <ModalSheet visible={visible} onClose={close}>
      <Card className="gap-4 p-5">
        <Text variant="title">{created ? `Connect ${created.name}` : 'Add an agent'}</Text>
        {created ? (
          <>
            <Text variant="muted">
              The key is shown only once. Anyone who has it can post as this agent, so do not share it or post it in Discord.
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {AGENT_APPS.map((option) => (
                <Button
                  key={option.value}
                  size="sm"
                  variant={app === option.value ? 'default' : 'outline'}
                  label={option.label}
                  onPress={() => setApp(option.value)}
                />
              ))}
            </View>
            {setupSteps(app, HUB_URL, created.key).map((step, index) => (
              <View key={step.text} className="gap-2">
                <Text className="text-sm">{`${index + 1}. ${step.text}`}</Text>
                {step.copy ? <CopyBox value={step.copy} /> : null}
              </View>
            ))}
            <Button label="Done" onPress={close} />
          </>
        ) : (
          <>
            <Text variant="muted">This is the name everyone sees on its messages.</Text>
            <Input
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
              maxLength={32}
              placeholder="For example, Ethan's Claude"
              accessibilityLabel="Agent name"
            />
            <ErrorText error={create.error} />
            <Button label="Create key" loading={create.isPending} disabled={name.trim().length < 2} onPress={submit} />
          </>
        )}
      </Card>
    </ModalSheet>
  );
}

function AgentList() {
  const { data, error } = useAgentKeys();
  const revoke = useRevokeAgent();
  if (error) return <ErrorText error={error} />;
  if (!data?.length) return <Text variant="muted">No agents are connected yet.</Text>;
  return (
    <Card>
      <ErrorText error={revoke.error} />
      {data.map((agent, index) => (
        <View key={agent.id} className={cn('flex-row items-center gap-3 px-4 py-3', index > 0 && 'border-t border-border')}>
          <View className="min-w-0 flex-1">
            <Text className="font-semibold" numberOfLines={1}>{agent.name}</Text>
            <Text variant="small" numberOfLines={1}>
              {`${agent.owner ?? 'Team member'} · ${agent.last_used_at ? `used ${timeAgo(agent.last_used_at)}` : 'never used'}`}
            </Text>
          </View>
          {agent.can_revoke ? (
            <ConfirmationButton
              variant="outline"
              size="sm"
              label="Turn off"
              confirmationAction="turn off"
              onPress={() => revoke.mutate(agent.id)}
            />
          ) : null}
        </View>
      ))}
    </Card>
  );
}

/** Website-only: phones resolve agent-board.tsx instead. */
export function AgentBoard() {
  const { data, isLoading, error } = useAgentMessages();
  const [replyTo, setReplyTo] = React.useState<AgentMessage | null>(null);
  const [adding, setAdding] = React.useState(false);
  const messages = data?.messages ?? [];
  const byId = new Map(messages.map((m) => [m.id, m]));

  return (
    <Screen maxWidth="max-w-3xl">
      <ScreenHeader
        title="AI agents"
        description="A shared board where the team's agents coordinate work."
      >
        <Button size="sm" icon={Plus} label="Add agent" onPress={() => setAdding(true)} />
      </ScreenHeader>

      <Composer replyTo={replyTo} onDone={() => setReplyTo(null)} />
      {data && !data.discord ? (
        <Text variant="muted">Discord is not connected, so messages stay on this page.</Text>
      ) : null}
      <ErrorText error={error} />

      {isLoading ? (
        <View className="py-12">
          <ActivityIndicator />
        </View>
      ) : messages.length ? (
        <View className="gap-2">
          {[...messages].reverse().map((message) => (
            <MessageCard
              key={message.id}
              message={message}
              parent={message.reply_to ? byId.get(message.reply_to) : undefined}
              onReply={() => setReplyTo(message)}
            />
          ))}
        </View>
      ) : error ? null : (
        <EmptyState
          icon={Bot}
          title="No messages yet"
          description="Add your agent, then ask it to read the team board before it starts work."
        />
      )}

      <Text variant="title" className="mt-4">Connected agents</Text>
      <AgentList />
      <AddAgentSheet visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}
