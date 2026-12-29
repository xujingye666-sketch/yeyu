// Tells card scripts, by SillyTavern's events, what changed in the app outside a message or a generation.
//
// Personas, cards, books, presets and settings are written from pages, commands and scripts alike, and every way
// ends in a save. So a change is found there: the state a save writes is compared with the one before it, and told
// once the save has succeeded. Only what a script listens for is looked at, while it listens.

/** @typedef {{ sections: string[], events: string[], look: () => any, tell: (before: any, after: any, emit: (event: string, args?: any[]) => void) => void }} HostChangeKind */
var _hostChangeSeen = new Map();
function hostChangeEmit(event, args) {
  cardFrontendBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES[event], args || []);
}
// By name or id: what was there before and is gone, what is new, and what reads differently.
function hostChangeRows(before, after) {
  return {
    gone: Array.from(before.keys()).filter(function (key) {
      return !after.has(key);
    }),
    fresh: Array.from(after.keys()).filter(function (key) {
      return !before.has(key);
    }),
    changed: Array.from(after.keys()).filter(function (key) {
      return before.has(key) && before.get(key).text !== after.get(key).text;
    }),
  };
}
/** @type {HostChangeKind[]} */
var HOST_CHANGE_KINDS = [
  {
    sections: ['personas'],
    events: [
      'PERSONA_CREATED',
      'PERSONA_UPDATED',
      'PERSONA_RENAMED',
      'PERSONA_DELETED',
      'PERSONA_LOCK_CHANGED',
    ],
    look: function () {
      return {
        rows: new Map(
          D.personas.map(function (persona) {
            var view = hostEntityPersonaView(persona);
            return [
              persona.id,
              {
                name: view.name,
                description: view.description,
                title: view.title,
                bound: JSON.stringify(view.connections),
                text: JSON.stringify(
                  Object.assign({}, view, { name: '', connections: [], is_default: false, image: persona._mediaHash })
                ),
              },
            ];
          })
        ),
      };
    },
    tell: function (before, after, emit) {
      var rows = hostChangeRows(before.rows, after.rows);
      rows.fresh.forEach(function (id) {
        var row = after.rows.get(id);
        emit('PERSONA_CREATED', [
          { avatarId: id, name: row.name, description: row.description, title: row.title },
        ]);
      });
      rows.gone.forEach(function (id) {
        emit('PERSONA_DELETED', [{ avatarId: id, name: before.rows.get(id).name }]);
      });
      after.rows.forEach(function (row, id) {
        var old = before.rows.get(id);
        if (old && old.name !== row.name)
          emit('PERSONA_RENAMED', [{ avatarId: id, oldName: old.name, newName: row.name }]);
        if (old && old.bound !== row.bound) emit('PERSONA_LOCK_CHANGED', [{ type: 'character' }]);
      });
      rows.changed.forEach(function (id) {
        emit('PERSONA_UPDATED', [id]);
      });
    },
  },
  {
    // Which one is in use: by the user's choice, or by the character now open.
    sections: ['meta'],
    events: ['PERSONA_CHANGED', 'PERSONA_LOCK_CHANGED'],
    look: function () {
      var active = getActivePersona();
      return { active: active ? active.id : '', usual: D.activePersonaId || '' };
    },
    tell: function (before, after, emit) {
      if (before.usual !== after.usual) emit('PERSONA_LOCK_CHANGED', [{ type: 'default' }]);
      if (before.active !== after.active) emit('PERSONA_CHANGED', [after.active]);
    },
  },
  {
    sections: ['meta'],
    events: ['SETTINGS_UPDATED', 'CHATCOMPLETION_MODEL_CHANGED'],
    look: function () {
      return { model: resolveApiRoute('chat').model, text: JSON.stringify(D.settings) };
    },
    // The settings are saved along with other things, mostly unchanged; those saves are not told.
    tell: function (before, after, emit) {
      if (before.model !== after.model) emit('CHATCOMPLETION_MODEL_CHANGED', [after.model]);
      if (before.text !== after.text) emit('SETTINGS_UPDATED');
    },
  },
  {
    sections: ['meta'],
    events: ['OAI_PRESET_SAVED', 'PRESET_RENAMED', 'PRESET_DELETED'],
    look: function () {
      return new Map(
        presetRows().map(function (row) {
          // An imported preset may carry the password or headers of a proxy, which are no script's business.
          return [row.name, { text: JSON.stringify(YeyuPure.redactExportCredentials(row.preset)) }];
        })
      );
    },
    tell: function (before, after, emit) {
      var rows = hostChangeRows(before, after),
        renamed =
          rows.gone.length === 1 &&
          rows.fresh.length === 1 &&
          before.get(rows.gone[0]).text === after.get(rows.fresh[0]).text;
      if (renamed) {
        emit('PRESET_RENAMED', [{ apiId: 'openai', oldName: rows.gone[0], newName: rows.fresh[0] }]);
        return;
      }
      rows.fresh.concat(rows.changed).forEach(function (name) {
        emit('OAI_PRESET_SAVED', [{ data: JSON.parse(after.get(name).text), presetName: name }]);
      });
      rows.gone.forEach(function (name) {
        emit('PRESET_DELETED', [{ apiId: 'openai', name: name }]);
      });
    },
  },
  {
    sections: ['characters'],
    events: ['CHARACTER_EDITED', 'CHARACTER_DELETED'],
    look: function () {
      return new Map(
        D.characters.map(function (char, index) {
          return [
            char.id,
            {
              index: index,
              char: char,
              text: JSON.stringify([
                char.name,
                char.description,
                char.personality,
                char.scenario,
                char.first_mes,
                char.alternate_greetings,
                char.mes_example,
                char.system_prompt,
                char.post_history_instructions,
                char.tags,
              ]),
            },
          ];
        })
      );
    },
    tell: function (before, after, emit) {
      var rows = hostChangeRows(before, after);
      rows.changed.forEach(function (id) {
        var row = after.get(id);
        emit('CHARACTER_EDITED', [
          { detail: { id: row.index, character: cloneData(hostEntityRawCharacter(row.char)) } },
        ]);
      });
      rows.gone.forEach(function (id) {
        var row = before.get(id);
        emit('CHARACTER_DELETED', [{ id: row.index, character: cloneData(hostEntityRawCharacter(row.char)) }]);
      });
    },
  },
  {
    sections: ['sessions'],
    events: ['CHAT_DELETED'],
    look: function () {
      var box = D.chats[D.currentCharId];
      return {
        char: D.currentCharId,
        ids: ((box && box.sessions) || []).map(function (session) {
          return session.id;
        }),
      };
    },
    tell: function (before, after, emit) {
      if (before.char !== after.char) return;
      before.ids.forEach(function (id) {
        if (!after.ids.includes(id)) emit('CHAT_DELETED', [id]);
      });
    },
  },
  {
    sections: ['worldbook'],
    events: ['WORLDINFO_UPDATED'],
    look: function () {
      return new Map(
        cardFrontendWorldbookCategories().map(function (category) {
          return [
            cardFrontendWorldbookName(category),
            { text: JSON.stringify(cardFrontendSillyTavernWorldInfo(category)) },
          ];
        })
      );
    },
    tell: function (before, after, emit) {
      var rows = hostChangeRows(before, after);
      rows.fresh.concat(rows.changed).forEach(function (name) {
        emit('WORLDINFO_UPDATED', [name, JSON.parse(after.get(name).text)]);
      });
    },
  },
];
function hostChangeHeard(kind) {
  return kind.events.some(function (event) {
    return cardFrontendEventHeard(CARD_FRONTEND_TAVERN_EVENT_VALUES[event]);
  });
}
// A script starts listening for an event: what stands now is what the next save is compared with.
function hostChangeWatch(name) {
  HOST_CHANGE_KINDS.forEach(function (kind) {
    if (
      !_hostChangeSeen.has(kind) &&
      kind.events.some(function (event) {
        return CARD_FRONTEND_TAVERN_EVENT_VALUES[event] === name;
      })
    )
      _hostChangeSeen.set(kind, kind.look());
  });
}
// With the last listener gone nothing is kept of what it was to be compared with.
function hostChangesUnwatch() {
  Array.from(_hostChangeSeen.keys()).forEach(function (kind) {
    if (!hostChangeHeard(kind)) _hostChangeSeen.delete(kind);
  });
}
// What a save is about to write of these sections, in the same turn as it is taken. The save goes on whatever happens
// here.
function hostChangesTake(sections) {
  try {
    return hostChangesBetween(sections);
  } catch (error) {
    console.error('变化通知未能生成', error);
    return [];
  }
}
function hostChangesBetween(sections) {
  return HOST_CHANGE_KINDS.filter(function (kind) {
    return (
      _hostChangeSeen.has(kind) &&
      kind.sections.some(function (section) {
        // The repository writes meta along with whatever else.
        return section === 'meta' || sections.includes(section);
      })
    );
  }).map(function (kind) {
    var before = _hostChangeSeen.get(kind),
      after = kind.look(),
      events = [];
    kind.tell(before, after, function (event, args) {
      events.push([event, args]);
    });
    return { kind: kind, before: before, after: after, events: events };
  });
}
// The save went through. Listeners run once the code that saved is done.
function hostChangesSaved(changes) {
  changes.forEach(function (change) {
    if (_hostChangeSeen.get(change.kind) !== change.before) return;
    _hostChangeSeen.set(change.kind, change.after);
    if (change.events.length)
      setTimeout(function () {
        change.events.forEach(function (event) {
          hostChangeEmit(event[0], event[1]);
        });
      }, 0);
  });
}
