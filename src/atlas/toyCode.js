// Made by scripts/build-toy-code.mjs: where each stop of a walkthrough is in its project's code, at one commit.
/** @type {Record<string, { sha: string, steps: [path: string, from: number, to: number][] }>} */
export const TOY_CODE = {
  'worldveil/dejavu': {
    sha: 'e56a4a221ad204654a191d217f92aebf3f058b62',
    steps: [
      ['dejavu/logic/fingerprint.py', 39, 45],
      ['dejavu/logic/fingerprint.py', 86, 86],
      ['dejavu/logic/fingerprint.py', 141, 155],
      ['dejavu/__init__.py', 189, 195],
    ],
  },
  'Project-OSRM/osrm-backend': {
    sha: '979726b4a3e5f0edb10750a1a166da13f98674b5',
    steps: [
      ['include/engine/geospatial_query.hpp', 89, 90],
      ['src/contractor/graph_contractor.cpp', 295, 299],
      ['include/engine/routing_algorithms/routing_base_ch.hpp', 121, 130],
      ['include/engine/routing_algorithms/routing_base_ch.hpp', 242, 249],
    ],
  },
  'ageitgey/face_recognition': {
    sha: '4800b6a44bee9f1a189b0912a2384268504ca4a7',
    steps: [
      ['face_recognition/api.py', 166, 169],
      ['face_recognition/api.py', 244, 244],
      ['face_recognition/api.py', 295, 296],
      ['face_recognition/api.py', 308, 308],
    ],
  },
  'wolfgarbe/SymSpell': {
    sha: '91fe939e9c1259813ee817e95239629c5badf8ec',
    steps: [
      ['SymSpell/SymSpell.cs', 179, 185],
      ['SymSpell/SymSpell.cs', 230, 236],
      ['SymSpell/SymSpell.cs', 513, 519],
      ['SymSpell/SymSpell.cs', 99, 101],
    ],
  },
  'nayuki/QR-Code-generator': {
    sha: '9a217d443937f60cc56c1458c39a211d7f2d3af5',
    steps: [
      ['python/qrcodegen.py', 105, 110],
      ['python/qrcodegen.py', 355, 361],
      ['python/qrcodegen.py', 312, 317],
      ['python/qrcodegen.py', 424, 429],
    ],
  },
  'benfred/implicit': {
    sha: '8a95dbe24ca675a6edd86aafb3b4cd5ae7287edf',
    steps: [
      ['implicit/cpu/als.py', 128, 130],
      ['implicit/cpu/als.py', 164, 177],
      ['implicit/cpu/topk.pyx', 47, 47],
      ['implicit/cpu/topk.pyx', 54, 54],
    ],
  },
  'google/zopfli': {
    sha: '9b5629e1d1e9890661902d5e0265de2e7359865b',
    steps: [
      ['src/zopfli/hash.c', 107, 114],
      ['src/zopfli/lz77.c', 495, 505],
      ['src/zopfli/lz77.c', 126, 128],
      ['src/zopfli/tree.c', 59, 65],
    ],
  },
  'rtklibexplorer/RTKLIB': {
    sha: 'a30fb2f327a8cf2358f255ecd4f0c6b43945067b',
    steps: [
      ['src/ephemeris.c', 824, 826],
      ['src/pntpos.c', 164, 167],
      ['src/pntpos.c', 260, 264],
      ['src/pntpos.c', 431, 438],
    ],
  },
  'official-stockfish/Stockfish': {
    sha: '288d1d9fddece1bad83f05e7415bd9010a7ba8bb',
    steps: [
      ['src/movegen.cpp', 292, 298],
      ['src/search.cpp', 1552, 1552],
      ['src/evaluate.cpp', 55, 61],
      ['src/search.cpp', 1610, 1624],
    ],
  },
  'apache/spamassassin': {
    sha: '49961d7e5acffbf514a71044e656cd78ffea3683',
    steps: [
      ['lib/Mail/SpamAssassin/Plugin/Bayes.pm', 1160, 1160],
      ['lib/Mail/SpamAssassin/Plugin/Bayes.pm', 597, 603],
      ['lib/Mail/SpamAssassin/Plugin/Bayes.pm', 1660, 1660],
      ['lib/Mail/SpamAssassin/Bayes/CombineChi.pm', 77, 79],
    ],
  },
  'xai-org/x-algorithm': {
    sha: '303c941ad2758d42e51c1224782d25782e9dcdb6',
    steps: [
      ['home-mixer/candidate_pipeline/phoenix_candidate_pipeline.rs', 434, 440],
      ['home-mixer/filters/author_socialgraph_filter.rs', 24, 30],
      ['home-mixer/scorers/phoenix_scorer.rs', 93, 99],
      ['xai-value-model/scoring.rs', 132, 138],
    ],
  },
  'CompVis/stable-diffusion': {
    sha: '21f890f9da3cfbeaba8e2ac3c425ee9e998d5229',
    steps: [
      ['ldm/modules/encoders/modules.py', 137, 143],
      ['ldm/models/diffusion/ddim.py', 123, 123],
      ['ldm/models/diffusion/ddim.py', 166, 172],
      ['ldm/models/autoencoder.py', 330, 333],
    ],
  },
  'signalapp/libsignal': {
    sha: '8e12b1526f34313ca1d5a59dcea355e47caecde8',
    steps: [
      ['rust/protocol/src/ratchet/keys.rs', 165, 171],
      ['rust/protocol/src/triple_ratchet.rs', 105, 111],
      ['rust/protocol/src/sealed_sender.rs', 890, 896],
      ['rust/protocol/src/session_management.rs', 186, 192],
    ],
  },
};
