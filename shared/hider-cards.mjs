import { randomInt } from 'node:crypto'

export const HIDER_CARDS = ['Signal Jam', 'Short Range', 'Time Toll', 'Line Lock', 'Second Chance']

export function shuffleHiderDeck() {
  const deck = HIDER_CARDS.flatMap(card => Array(4).fill(card))
  for (let index = deck.length - 1; index > 0; index--) {
    const other = randomInt(index + 1)
    ;[deck[index], deck[other]] = [deck[other], deck[index]]
  }
  return deck
}

export function resetHiderCards(room) {
  room.hand = []
  room.cardDeck = shuffleHiderDeck()
  room.cardOffers = []
  room.questionCurse = null
}

export function activeQuestionCurse(room, now) {
  if (room.questionCurse?.until > now) return room.questionCurse
  // Older saved rooms may have an active Signal Jam without a curse object.
  return room.radarBlockedUntil > now ? { card: 'Signal Jam', until: room.radarBlockedUntil } : null
}

export function drawHiderReward(room, count) {
  if (!room.cardDeck) {
    room.cardDeck = shuffleHiderDeck()
    for (const card of room.hand) {
      const index = room.cardDeck.indexOf(card)
      if (index >= 0) room.cardDeck.splice(index, 1)
    }
  }
  const cards = room.cardDeck.splice(0, count)
  if (!cards.length) return false
  room.cardOffers ??= []
  if (cards.length === 1 && room.hand.length < 3 && !room.cardOffers.length) room.hand.push(cards[0])
  else room.cardOffers.push(cards)
  return true
}
