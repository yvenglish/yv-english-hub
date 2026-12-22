// Antes do suporte a espanhol, os episódios não tinham course e eram de inglês.
// Não alterar metadados de idioma já explícitos (inclusive valores desconhecidos).
export const isLegacyLibraryEpisode = episode =>
  episode?.course === undefined || episode?.course === null || episode?.course === '';
