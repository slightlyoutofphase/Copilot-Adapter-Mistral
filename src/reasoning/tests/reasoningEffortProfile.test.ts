import { describe, expect, it } from 'vitest';
import {
    BuildReasoningEffortSchema,
    ResolveReasoningEffortForRequest,
    ResolveReasoningEffortProfile,
} from '../reasoningEffortProfile.js';
import type { MistralModel } from '../../types.js';

describe( `ResolveReasoningEffortProfile`, () => {
    it.each( [
        `mistral-large-4`,
        `mistral-large-4-0`,
        `mistral-5-nano`,
        `mistral-5-0-nano`,
        `mistral-5-nano-2612`,
        `mistral-5-flash`,
        `mistral-5-0-flash`,
        `mistral-5-flash-latest`,
    ] )( `maps %s to low/medium/high`, ( modelId ) => {
        expect( ResolveReasoningEffortProfile( modelId ) ).toEqual( {
            levels: [ `low`, `medium`, `high` ],
            defaultLevel: `high`,
        } );
    } );

    it.each( [
        `mistral-small-2603`,
        `mistral-small-4`,
        `mistral-medium-3-5`,
        `mistral-medium-3-5-2604`,
    ] )( `maps %s to none/high`, ( modelId ) => {
        expect( ResolveReasoningEffortProfile( modelId ) ).toEqual( {
            levels: [ `none`, `high` ],
            defaultLevel: `high`,
        } );
    } );

    it.each( [
        `zai-glm-5-3`,
        `zai-glm-5-3-flash`,
    ] )( `maps %s to low/high/max`, ( modelId ) => {
        expect( ResolveReasoningEffortProfile( modelId ) ).toEqual( {
            levels: [ `low`, `high`, `max` ],
            defaultLevel: `high`,
        } );
    } );

    it( `returns undefined for non-reasoning models`, () => {
        expect( ResolveReasoningEffortProfile( `codestral-2508` ) ).toBeUndefined();
    } );
} );

describe( `BuildReasoningEffortSchema`, () => {
    it( `emits a VS Code reasoning group enum for supported models`, () => {
        const model: MistralModel = {
            id: `mistral-5-flash`,
            name: `mistral-5-flash`,
            maxInputTokens: 744000,
            maxContextWindowTokens: 1000000,
            maxOutputTokens: 256000,
            defaultCompletionTokens: 256000,
            toolCalling: true,
            supportsParallelToolCalls: true,
            supportsReasoning: true,
            reasoningEffortLevels: [ `low`, `medium`, `high` ],
            defaultReasoningEffort: `high`,
            supportsCompletionFim: false,
            completionChat: true,
        };
        const schema = BuildReasoningEffortSchema( model );
        expect( schema ).toBeDefined();
        expect( schema?.group ).toBe( `reasoning` );
        expect( schema?.enum ).toEqual( [ `low`, `medium`, `high` ] );
        expect( schema?.default ).toBe( `high` );
    } );
} );

describe( `ResolveReasoningEffortForRequest`, () => {
    it( `rejects unsupported levels for Mistral Large 4 / 5`, () => {
        const model = { supportsReasoning: true, reasoningEffortLevels: [ `low`, `medium`, `high` ] };
        expect( ResolveReasoningEffortForRequest( `medium`, model ) ).toBe( `medium` );
        expect( ResolveReasoningEffortForRequest( `none`, model ) ).toBeUndefined();
        expect( ResolveReasoningEffortForRequest( `off`, model ) ).toBeUndefined();
        expect( ResolveReasoningEffortForRequest( `max`, model ) ).toBeUndefined();
    } );

    it( `maps off to none for Mistral Small 4 / Medium 3.5`, () => {
        const model = { supportsReasoning: true, reasoningEffortLevels: [ `none`, `high` ] };
        expect( ResolveReasoningEffortForRequest( `off`, model ) ).toBe( `none` );
        expect( ResolveReasoningEffortForRequest( `high`, model ) ).toBe( `high` );
        expect( ResolveReasoningEffortForRequest( `medium`, model ) ).toBeUndefined();
    } );
} );
