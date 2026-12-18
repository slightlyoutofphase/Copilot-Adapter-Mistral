import type { ContextWindowLimits } from './contextWindowLimits.js';
import type { ContextWindowBudget } from './contextWindowBudget.js';
import { DEFAULT_MAX_OUTPUT_TOKENS } from '../types.js';

export class ContextWindowResolver {
    public ResolveLimits ( contextWindowTokens: unknown, outputLimitTokens?: unknown ): ContextWindowLimits {
        const maxContextWindowTokens = this.__RequirePositiveInteger( contextWindowTokens, `model context window` );
        if ( maxContextWindowTokens < 2 ) {
            throw new TypeError( `[Mistral] Model context window must leave room for input and output.` );
        }
        const maxOutputTokens = outputLimitTokens === undefined
            ? ( maxContextWindowTokens > DEFAULT_MAX_OUTPUT_TOKENS
                ? DEFAULT_MAX_OUTPUT_TOKENS
                : Math.max( 1, Math.floor( maxContextWindowTokens / 2 ) ) )
            : Math.min(
                this.__RequirePositiveInteger( outputLimitTokens, `model output limit` ),
                maxContextWindowTokens - 1,
            );
        return {
            maxContextWindowTokens,
            maxInputTokens: maxContextWindowTokens - maxOutputTokens,
            maxOutputTokens,
        };
    }

    public ResolveSelection ( modelInputLimit: unknown, selection: unknown ): ContextWindowBudget {
        const maxInputTokens = this.__RequirePositiveInteger( modelInputLimit, `model input limit` );
        const requestedTokens = selection === undefined
            ? maxInputTokens
            : this.__RequirePositiveInteger( selection, `contextSize` );
        return {
            requestedTokens,
            effectiveTokens: Math.min( requestedTokens, maxInputTokens ),
            maxInputTokens,
        };
    }

    private __RequirePositiveInteger ( value: unknown, name: string ): number {
        if ( typeof value !== `number` || !Number.isSafeInteger( value ) || value <= 0 ) {
            throw new TypeError( `[Mistral] ${ name } must be a finite positive safe integer.` );
        }
        return value;
    }
}
