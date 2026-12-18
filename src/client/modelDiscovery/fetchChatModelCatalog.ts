import type { Mistral } from '@mistralai/mistralai';
import type { MistralModel } from '../../types.js';
import type { MistralClientLogger } from '../clientLogger.js';
import { CapabilityModelStore } from '../modelStore.js';
import { CreateAuthoredModelCards } from './createAuthoredModelCards.js';
import type { KnownModelCard } from './knownModelCard.js';
import { ModelCardConverter } from './modelCardConverter.js';
import { fetchModelCatalog, type CatalogCacheStore } from './fetchModelCatalog.js';

function deduplicateApiAliasGroups ( cards: readonly KnownModelCard[] ): KnownModelCard[] {
    if ( cards.length <= 1 ) {
        return [ ...cards ];
    }
    const indexById = new Map<string, number>();
    for ( let i = 0; i < cards.length; i++ ) {
        indexById.set( cards[ i ].id, i );
    }
    const parent = cards.map( ( _card, index ) => {
        return index;
    } );
    const find = ( idx: number ): number => {
        let root = idx;
        while ( parent[ root ] !== root ) {
            root = parent[ root ];
        }
        let cursor = idx;
        while ( parent[ cursor ] !== root ) {
            const next = parent[ cursor ];
            parent[ cursor ] = root;
            cursor = next;
        }
        return root;
    };
    const unite = ( a: number, b: number ): void => {
        const rootA = find( a );
        const rootB = find( b );
        if ( rootA !== rootB ) {
            parent[ rootB ] = rootA;
        }
    };
    for ( let i = 0; i < cards.length; i++ ) {
        for ( const alias of cards[ i ].aliases ?? [] ) {
            const targetIndex = indexById.get( alias );
            if ( targetIndex !== undefined ) {
                unite( i, targetIndex );
            }
        }
    }
    const groups = new Map<number, KnownModelCard[]>();
    for ( let i = 0; i < cards.length; i++ ) {
        const root = find( i );
        const group = groups.get( root );
        if ( group ) {
            group.push( cards[ i ] );
        } else {
            groups.set( root, [ cards[ i ] ] );
        }
    }
    const scoreCard = ( card: KnownModelCard ): number => {
        let score = 0;
        if ( !card.deprecation ) {
            score += 100;
        }
        if ( !card.id.endsWith( `-latest` ) ) {
            score += 20;
        }
        if ( card.name && card.id === card.name.trim() ) {
            score += 10;
        }
        if ( !/-\d{4}$/.test( card.id ) ) {
            score += 5;
        }
        return score;
    };
    const merged: KnownModelCard[] = [];
    for ( const group of groups.values() ) {
        if ( group.length === 1 ) {
            merged.push( group[ 0 ] );
            continue;
        }
        let winner = group[ 0 ];
        let winnerScore = scoreCard( winner );
        for ( let i = 1; i < group.length; i++ ) {
            const candidateScore = scoreCard( group[ i ] );
            if ( candidateScore > winnerScore ) {
                winner = group[ i ];
                winnerScore = candidateScore;
            }
        }
        const combinedAliases = new Set<string>( winner.aliases ?? [] );
        for ( const member of group ) {
            if ( member.id !== winner.id ) {
                combinedAliases.add( member.id );
            }
            for ( const alias of member.aliases ?? [] ) {
                if ( alias !== winner.id ) {
                    combinedAliases.add( alias );
                }
            }
        }
        merged.push( {
            ...winner,
            aliases: [ ...combinedAliases ],
        } );
    }
    return merged;
}

function disambiguateCollidingNames ( models: MistralModel[] ): void {
    const counts = new Map<string, number>();
    for ( const model of models ) {
        const key = model.name.trim().toLowerCase();
        counts.set( key, ( counts.get( key ) ?? 0 ) + 1 );
    }
    for ( const model of models ) {
        const key = model.name.trim().toLowerCase();
        if ( ( counts.get( key ) ?? 0 ) > 1 && model.name.trim() !== model.id ) {
            model.name = `${ model.name } (${ model.id })`;
        }
    }
}

export async function FetchChatModelCatalog (
    client: Mistral,
    log: MistralClientLogger,
    cache?: CatalogCacheStore,
): Promise<MistralModel[]> {
    // Prefer the official /model-catalog (vibe-code surface) with cache
    // fail-open; fall back to GET /v1/models when the catalog is unavailable.
    const catalogCards = await fetchModelCatalog( log, cache );
    let apiCards: KnownModelCard[] | undefined = catalogCards;
    if ( !apiCards ) {
        const response = await client.models.list();
        if ( !response.data ) {
            log.error( `[Mistral] Failed to fetch models. Check API key and network connectivity.` );
            return [];
        }
        apiCards = [];
        for ( const card of response.data ) {
            if ( !card || ( card.type !== `base` && card.type !== `fine-tuned` ) ) {
                continue;
            }
            if ( typeof card.id !== `string` || !card.id.trim() ) {
                continue;
            }
            if ( !apiCards.some( existing => {
                return existing.id === card.id;
            } ) ) {
                apiCards.push( card );
            }
        }
    }
    const deduplicatedApiCards = deduplicateApiAliasGroups( apiCards );
    const byId = new Map<string, KnownModelCard>();
    for ( const card of CreateAuthoredModelCards() ) {
        byId.set( card.id, card );
    }
    const apiIdentifiers = new Set<string>();
    for ( const card of deduplicatedApiCards ) {
        if ( !apiIdentifiers.has( card.id ) ) {
            byId.set( card.id, card );
            apiIdentifiers.add( card.id );
        }
    }
    for ( const [ identifier ] of byId ) {
        if ( apiIdentifiers.has( identifier ) ) {
            continue;
        }
        const declaredByApi = [ ...byId.values() ].some( candidate => {
            return apiIdentifiers.has( candidate.id ) && candidate.aliases?.includes( identifier );
        } );
        if ( declaredByApi ) {
            byId.delete( identifier );
        }
    }
    const convertedModels: MistralModel[] = [];
    const converter = new ModelCardConverter();
    for ( const card of byId.values() ) {
        try {
            convertedModels.push( {
                ...converter.Convert( card ),
                catalogSource: apiIdentifiers.has( card.id ) ? `api` : `provisioned`,
            } );
        } catch ( error ) {
            log.warn( `[Mistral] Skipping invalid model "${ card.id }": ${ String( error ) }` );
        }
    }
    disambiguateCollidingNames( convertedModels );
    const store = CapabilityModelStore.getInstance();
    store.clear();
    for ( const model of convertedModels ) {
        store.insertModel( model );
    }
    return store.getChatModels();
}
