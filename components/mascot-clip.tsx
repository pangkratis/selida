import { PeekFriend, type PeekFriendProps } from '@/components/mascot/peek-friend';

/** The blue square peeking over an edge. Thin wrapper kept while screens move to MascotSlot. */
export function SquarePeek(props: Omit<PeekFriendProps, 'friend'>) {
    return <PeekFriend friend="square" {...props} />;
}
